'use server'

// Pago con tarjeta de los extras que el socio agregó a una reserva ya hecha.
import { getStripe } from '@/lib/stripe'
import { createServiceClient } from '@/lib/supabase/service'
import { escapeHtml, mxn, notifyAdmin, sendPlainEmail } from '@/lib/partners'
import type { ExtraItem } from '@/lib/booking-extras'

type Result = { error: string | null; clientSecret?: string }

async function loadRequest(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null
  const service = createServiceClient()
  const { data } = await service
    .from('booking_extra_requests')
    .select('id, booking_id, partner_id, items, total_mxn, status, stripe_payment_intent_id, bookings(id, guest_name, guest_email, stripe_customer_id, check_in, check_out, property_id, properties(name))')
    .eq('token', token)
    .maybeSingle()
  return data
}

export async function startExtrasPayment(token: string): Promise<Result> {
  const req = await loadRequest(token)
  if (!req) return { error: 'Este link ya no es válido.' }
  if (req.status !== 'pending') return { error: req.status === 'paid' ? 'Estos extras ya están pagados.' : 'Este cobro fue cancelado.' }
  const stripe = getStripe()

  // Si ya se había empezado un pago, reusar el mismo (evita cobros dobles).
  if (req.stripe_payment_intent_id) {
    const pi = await stripe.paymentIntents.retrieve(req.stripe_payment_intent_id as string)
    if (pi.status !== 'canceled' && pi.status !== 'succeeded' && pi.client_secret) return { error: null, clientSecret: pi.client_secret }
  }
  const booking = (Array.isArray(req.bookings) ? req.bookings[0] : req.bookings) as { stripe_customer_id: string | null; guest_email: string | null } | null
  const pi = await stripe.paymentIntents.create({
    amount: Math.round(Number(req.total_mxn) * 100),
    currency: 'mxn',
    customer: booking?.stripe_customer_id || undefined,
    receipt_email: booking?.guest_email || undefined,
    metadata: { kind: 'booking_extras', request_id: req.id as string, booking_id: req.booking_id as string },
  })
  const service = createServiceClient()
  await service.from('booking_extra_requests').update({ stripe_payment_intent_id: pi.id }).eq('id', req.id)
  return { error: null, clientSecret: pi.client_secret ?? undefined }
}

export async function finalizeExtrasPayment(token: string, paymentIntentId: string): Promise<{ error: string | null }> {
  const req = await loadRequest(token)
  if (!req) return { error: 'Este link ya no es válido.' }
  if (req.status === 'paid') return { error: null }
  const stripe = getStripe()
  const pi = await stripe.paymentIntents.retrieve(paymentIntentId)
  if (pi.status !== 'succeeded') return { error: 'El pago todavía no se confirma. Espera un momento e intenta de nuevo.' }
  if (pi.metadata?.request_id !== req.id || pi.amount !== Math.round(Number(req.total_mxn) * 100)) {
    return { error: 'El pago no coincide con este cobro. Escríbenos por WhatsApp.' }
  }

  const service = createServiceClient()
  // Marcar como pagado solo una vez (si dos pestañas llegan aquí a la vez).
  const { data: claimed } = await service
    .from('booking_extra_requests')
    .update({ status: 'paid', paid_at: new Date().toISOString(), stripe_payment_intent_id: pi.id })
    .eq('id', req.id)
    .eq('status', 'pending')
    .select('id')
  if (!claimed || claimed.length === 0) return { error: null }

  const items = (req.items as ExtraItem[]) ?? []
  // Al insertarlos, los triggers ponen el precio del socio y le suman a su pago.
  const { error } = await service.from('booking_addons').insert(
    items.map((i) => ({
      booking_id: req.booking_id,
      addon_id: i.addon_id,
      name: i.name,
      unit_price_mxn: i.unit_price_mxn,
      quantity: i.quantity,
      subtotal_mxn: i.subtotal_mxn,
    }))
  )
  if (error) console.warn('[booking-extras] no se guardaron los extras:', error.message)

  const booking = (Array.isArray(req.bookings) ? req.bookings[0] : req.bookings) as {
    guest_name: string
    check_in: string
    check_out: string
    properties: { name: string } | { name: string }[] | null
  } | null
  const prop = booking ? ((Array.isArray(booking.properties) ? booking.properties[0] : booking.properties) as { name: string } | null) : null
  const list = items.map((i) => `• ${i.quantity} × ${escapeHtml(i.name)}`).join('\n')
  const partnerTotal = items.reduce((s, i) => s + i.partner_unit_price_mxn * i.quantity, 0)
  const head = `${escapeHtml(booking?.guest_name ?? '')} · ${escapeHtml(prop?.name ?? '')} (${booking?.check_in} → ${booking?.check_out})`
  await notifyAdmin(`Extras pagados: ${prop?.name ?? ''}`, [
    `El huésped pagó extras de su reserva: ${head}.`,
    partnerTotal > 0
      ? `${list}\nCobrado: ${mxn(Number(req.total_mxn))} · al socio: ${mxn(partnerTotal)} (completo, sin comisión).`
      : `${list}\nCobrado: ${mxn(Number(req.total_mxn))} (extras de Huasca Retreats).`,
  ])
  if (req.partner_id && partnerTotal > 0) {
    const { data: partner } = await service.from('partners').select('email, name').eq('id', req.partner_id).maybeSingle()
    if (partner?.email) {
      // Al socio: solo su precio, nunca lo que pagó el huésped.
      await sendPlainEmail(partner.email as string, `Pagaron extras: ${prop?.name ?? ''}`, [
        `Hola ${escapeHtml(String(partner.name ?? ''))},`,
        `${head} pagó estos extras:\n${list}`,
        `Recibes ${mxn(partnerTotal)} completos por ellos, junto con el pago de la reserva.`,
      ])
    }
  }
  return { error: null }
}
