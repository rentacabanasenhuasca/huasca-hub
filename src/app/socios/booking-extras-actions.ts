'use server'

// El socio (o su personal con permiso) agrega extras a una reserva ya hecha.
// Se crea una solicitud con link de pago para el huésped. Al huésped se le
// cobra el precio con el margen de Huasca Retreats; al socio se le paga su
// precio completo (sin el 5%).
import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { requirePartnerAccess, canSeeProperty, escapeHtml, notifyAdmin, sendPlainEmail, mxn } from '@/lib/partners'
import { createServiceClient } from '@/lib/supabase/service'
import { isUuid } from '@/lib/is-uuid'
import { todayInMexicoStr } from '@/lib/dates'
import { SITE_URL } from '@/lib/site'
import { eligiblePartnerAddons, extrasLink, type ExtraItem } from '@/lib/booking-extras'

type Result = { error: string | null; link?: string }

async function loadBooking(bookingId: string) {
  const access = await requirePartnerAccess('can_add_booking_extras')
  if (!isUuid(bookingId)) return { access, booking: null }
  const service = createServiceClient()
  const { data: booking } = await service
    .from('bookings')
    .select('id, property_id, partner_id, status, check_in, check_out, guest_name, guest_email, lang, properties(name)')
    .eq('id', bookingId)
    .eq('partner_id', access.partner.id)
    .maybeSingle()
  if (!booking || !canSeeProperty(access, booking.property_id as string)) return { access, booking: null }
  return { access, booking }
}

export async function createBookingExtraRequest(bookingId: string, picks: { addonId: string; quantity: number }[]): Promise<Result> {
  const { access, booking } = await loadBooking(bookingId)
  if (!booking) return { error: 'No encontramos esa reserva.' }
  if (booking.status !== 'confirmed') return { error: 'Esa reserva está cancelada.' }
  if ((booking.check_out as string) < todayInMexicoStr()) return { error: 'Esa estancia ya terminó.' }

  const addons = await eligiblePartnerAddons(access.partner.id, booking.property_id as string)
  const byId = new Map(addons.map((a) => [a.id, a]))
  const items: ExtraItem[] = []
  for (const p of picks) {
    const a = byId.get(p.addonId)
    const qty = Math.round(Number(p.quantity))
    if (!a || !Number.isFinite(qty) || qty <= 0) continue
    const quantity = a.unit === 'flat' ? 1 : Math.min(a.max_quantity, Math.max(a.min_quantity, qty))
    items.push({
      addon_id: a.id,
      name: a.name,
      quantity,
      unit_price_mxn: a.guest_price,
      partner_unit_price_mxn: a.partner_price,
      subtotal_mxn: a.guest_price * quantity,
    })
  }
  if (items.length === 0) return { error: 'Elige al menos un extra.' }
  const total = items.reduce((s, i) => s + i.subtotal_mxn, 0)
  if (total < 10) return { error: 'El total es muy bajo para cobrarlo con tarjeta.' }

  const service = createServiceClient()
  const token = randomBytes(18).toString('base64url')
  const { error } = await service.from('booking_extra_requests').insert({
    token,
    booking_id: booking.id,
    partner_id: access.partner.id,
    items,
    total_mxn: total,
    created_by_staff_id: access.staff?.id ?? null,
  })
  if (error) return { error: `No se pudo crear: ${error.message}` }

  const lang = booking.lang as string | null
  const link = extrasLink(SITE_URL, token, lang)
  const prop = (Array.isArray(booking.properties) ? booking.properties[0] : booking.properties) as { name: string } | null
  const list = items.map((i) => `• ${i.quantity} × ${escapeHtml(i.name)}`).join('\n')
  if (booking.guest_email) {
    const en = lang === 'en'
    await sendPlainEmail(
      booking.guest_email as string,
      en ? `Extras for your stay at ${prop?.name ?? 'Huasca Retreats'}` : `Extras para tu estancia en ${prop?.name ?? 'Huasca Retreats'}`,
      en
        ? [
            `Hi ${escapeHtml(String(booking.guest_name ?? ''))},`,
            `These extras were added to your stay:\n${list}`,
            `<a href="${link}" style="display:inline-block;background:#c9a227;color:#1d2a3a;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600;">Review and pay extras</a>`,
            `If you didn't ask for them, just ignore this email.`,
          ]
        : [
            `Hola ${escapeHtml(String(booking.guest_name ?? ''))},`,
            `Se agregaron estos extras a tu estancia:\n${list}`,
            `<a href="${link}" style="display:inline-block;background:#c9a227;color:#1d2a3a;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600;">Ver y pagar extras</a>`,
            `Si tú no los pediste, ignora este correo.`,
          ]
    )
  }
  const who = access.staff ? `${escapeHtml(access.staff.name)} (equipo de ${escapeHtml(access.partner.name)})` : escapeHtml(access.partner.name)
  await notifyAdmin(`Extras por cobrar: ${prop?.name ?? ''}`, [
    `${who} agregó extras a la reserva de <strong>${escapeHtml(String(booking.guest_name ?? ''))}</strong> en ${escapeHtml(prop?.name ?? '')} (${booking.check_in} → ${booking.check_out}).`,
    `${list}\nTotal al huésped: ${mxn(total)} · al socio: ${mxn(items.reduce((s, i) => s + i.partner_unit_price_mxn * i.quantity, 0))}`,
    `Se le mandó al huésped el link de pago. Te avisamos cuando lo pague.`,
  ])

  revalidatePath(`/socios/reserva/${booking.id}/extras`)
  revalidatePath('/socios')
  return { error: null, link }
}

export async function cancelBookingExtraRequest(requestId: string): Promise<Result> {
  const access = await requirePartnerAccess('can_add_booking_extras')
  if (!isUuid(requestId)) return { error: 'No encontrado.' }
  const service = createServiceClient()
  const { data: req } = await service
    .from('booking_extra_requests')
    .select('id, booking_id, status, bookings(property_id)')
    .eq('id', requestId)
    .eq('partner_id', access.partner.id)
    .maybeSingle()
  const b = (Array.isArray(req?.bookings) ? req?.bookings[0] : req?.bookings) as { property_id: string } | null
  if (!req || !b || !canSeeProperty(access, b.property_id)) return { error: 'No encontrado.' }
  if (req.status !== 'pending') return { error: 'Ese cobro ya no se puede cancelar.' }
  await service.from('booking_extra_requests').update({ status: 'cancelled' }).eq('id', requestId).eq('status', 'pending')
  revalidatePath(`/socios/reserva/${req.booking_id}/extras`)
  revalidatePath('/socios')
  return { error: null }
}
