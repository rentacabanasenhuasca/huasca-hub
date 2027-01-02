// Convierte un pago de Stripe ya cobrado en reserva, UNA sola vez.
//
// Lo llaman tres caminos que pueden coincidir:
//   1. el navegador del huésped, justo después de pagar (lo normal),
//   2. el webhook de Stripe, si está configurado,
//   3. la revisión automática de cada minuto (instrumentation.ts), que rescata
//      los pagos de quien cerró la página antes de que se creara su reserva.
// La fila de stripe_checkouts es el candado: solo quien la pasa de pending a
// processing crea la reserva o reembolsa; los demás esperan el resultado. Sin
// eso, el segundo vería "fechas ocupadas" (por la reserva del primero) y
// reembolsaría una reserva buena.
import { randomUUID } from 'crypto'
import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/lib/supabase/service'
import { getStripe } from '@/lib/stripe'
import { resolveAddons, type AddonSelection } from '@/lib/addons'
import { markCart } from '@/lib/carts'
import { isUuid } from '@/lib/is-uuid'
import { escapeHtml, mxn, notifyAdmin } from '@/lib/partners'
import { POLICIES_VERSION } from '@/lib/policies'
import type { QuoteProperty } from '@/lib/booking-quote'
import type { GuestCounts } from '@/lib/occupancy'
import { finalizeBooking, type GuestInfo } from '@/app/cabanas/[id]/reservar/booking-finalize'
import { loadGroupQuote } from '@/app/reservar-grupo/load'

export type SingleCheckoutParams = {
  propertyId: string
  checkin: string
  checkout: string
  guests: GuestCounts
  guestInfo: GuestInfo
  // Extras opcionales elegidos por el huésped — solo id + cantidad, nunca
  // precio: el precio real siempre se vuelve a leer de la base de datos
  // (ver resolveAddons en @/lib/addons).
  addonSelections?: AddonSelection[]
  // Código de descuento escrito por el huésped — el monto real siempre se
  // vuelve a calcular en el servidor (ver resolveDiscountCode).
  discountCode?: string
}

export type GroupCheckoutParams = {
  ids: string[]
  checkin: string
  checkout: string
  guests: GuestCounts
  guestInfo: GuestInfo
}

type Checkout = { kind: 'single'; params: SingleCheckoutParams } | { kind: 'group'; params: GroupCheckoutParams }
type Row = Checkout & {
  payment_intent_id: string
  cart_id: string | null
  status: 'pending' | 'processing' | 'booked' | 'refunded' | 'failed' | 'canceled'
  attempts: number
  claimed_at: string | null
  booking_id: string | null
  error: string | null
  policies_accepted_at: string
  policies_version: string
}
export type ConfirmResult = { bookingId: string } | { error: string }

const MAX_ATTEMPTS = 5
// Más que lo que puede tardar una confirmación real (incluye los correos):
// pasado esto, el proceso que la tenía se murió a medias.
const STALE_MINUTES = 10
const PENDING_ERROR =
  'Recibimos tu pago y estamos terminando de confirmar tu reserva. No vuelvas a pagar: te llegará un correo en unos minutos o escríbenos por WhatsApp.'

export async function loadProperty(propertyId: string): Promise<QuoteProperty & { host_id: string }> {
  const { data: property, error } = await createServiceClient()
    .from('properties')
    .select(
      'id, host_id, capacity, base_occupancy, max_children, max_infants, infants_count_toward_capacity, pet_friendly, weekday_price_mxn, weekend_price_mxn, extra_guest_fee_mxn, pet_fee_mxn, min_nights'
    )
    .eq('id', propertyId)
    .eq('status', 'published')
    .neq('booking_mode', 'whatsapp')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!property) throw new Error('Cabaña no encontrada.')
  return property as QuoteProperty & { host_id: string }
}

/** Guarda el checkout ANTES de cobrar. Si falla no se frena la venta: queda el
 * camino de siempre (el navegador confirma al terminar de pagar). */
export async function saveStripeCheckout(paymentIntentId: string, checkout: Checkout, cartId?: string) {
  const { error } = await createServiceClient()
    .from('stripe_checkouts')
    .insert({
      payment_intent_id: paymentIntentId,
      kind: checkout.kind,
      params: checkout.params,
      cart_id: cartId && isUuid(cartId) ? cartId : null,
      policies_accepted_at: new Date().toISOString(),
      policies_version: POLICIES_VERSION,
    })
  if (error) console.error('[stripe-checkout] no se guardó', paymentIntentId, error.message)
}

async function book(
  supabase: SupabaseClient,
  pi: Stripe.PaymentIntent,
  checkout: Checkout
): Promise<{ ok: true; bookingId: string } | { ok: false; error: string }> {
  const providerFields = {
    stripe_customer_id: typeof pi.customer === 'string' ? pi.customer : null,
    stripe_payment_method_id: typeof pi.payment_method === 'string' ? pi.payment_method : null,
    stripe_payment_intent_id: pi.id,
  }

  if (checkout.kind === 'single') {
    const p = checkout.params
    const property = await loadProperty(p.propertyId)
    const addons = await resolveAddons(supabase, property.host_id, p.propertyId, p.addonSelections ?? [])
    return finalizeBooking(supabase, {
      property,
      hostId: property.host_id,
      checkin: p.checkin,
      checkout: p.checkout,
      guests: p.guests,
      guestInfo: p.guestInfo,
      provider: 'stripe',
      providerFields,
      totalCharged: pi.amount / 100,
      addonItems: addons.items,
      discountCode: p.discountCode,
    })
  }

  const p = checkout.params
  const quote = await loadGroupQuote(supabase, p.ids, p.checkin, p.checkout, p.guests)
  if (!quote.ok) return { ok: false, error: `${quote.error} Tu cobro será reembolsado automáticamente.` }
  if (Math.round(quote.total * 100) !== pi.amount) {
    return { ok: false, error: 'El precio cambió mientras pagabas. Tu cobro será reembolsado automáticamente.' }
  }
  const groupId = randomUUID()
  const created: string[] = []
  for (let i = 0; i < quote.cabins.length; i++) {
    const cabin = quote.cabins[i]
    const result = await finalizeBooking(supabase, {
      property: cabin,
      hostId: cabin.host_id,
      checkin: p.checkin,
      checkout: p.checkout,
      guests: quote.split[i],
      guestInfo: p.guestInfo,
      provider: 'stripe',
      providerFields,
      totalCharged: quote.totals[i],
      groupId,
    })
    if (!result.ok) {
      // Se deshacen las que ya se crearon y se devuelve todo el cobro.
      for (const id of created) {
        await supabase.from('blocked_dates').delete().eq('booking_id', id)
        await supabase.from('payments').delete().eq('booking_id', id)
        await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', id)
      }
      return result
    }
    created.push(result.bookingId)
  }
  return { ok: true, bookingId: created[0] }
}

async function refund(pi: Stripe.PaymentIntent) {
  try {
    await getStripe().refunds.create({ payment_intent: pi.id }, { idempotencyKey: `checkout-refund-${pi.id}` })
    return true
  } catch (err) {
    console.error('[stripe-checkout] no se pudo reembolsar', pi.id, (err as Error).message)
    return false
  }
}

async function alertAdmin(pi: Stripe.PaymentIntent, checkout: Checkout, subject: string, text: string) {
  const g = checkout.params.guestInfo
  await notifyAdmin(subject, [
    text,
    `${escapeHtml(g.name)} · ${escapeHtml(g.phone ?? '')} · ${escapeHtml(g.email)}\nFechas: ${checkout.params.checkin} → ${checkout.params.checkout}\nMonto: ${mxn(pi.amount / 100)}`,
    `Pago en Stripe: https://dashboard.stripe.com/payments/${pi.id}`,
  ]).catch((err) => console.warn('[stripe-checkout] aviso', (err as Error).message))
}

/** ¿Este pago ya tiene reserva? "partial" = se quedó a medio crear. */
async function findBookings(supabase: SupabaseClient, row: Row) {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, blocked_dates(id), payments(id)')
    .eq('stripe_payment_intent_id', row.payment_intent_id)
    .neq('status', 'cancelled')
    .order('created_at')
  if (error) throw new Error(error.message)
  if (!data?.length) return { state: 'none' as const }
  const expected = row.kind === 'group' ? new Set(row.params.ids).size : 1
  const has = (v: unknown) => (Array.isArray(v) ? v.length > 0 : Boolean(v))
  const complete = data.length >= expected && data.every((b) => has(b.blocked_dates) && has(b.payments))
  return { state: complete ? ('complete' as const) : ('partial' as const), bookingId: data[0].id as string }
}

async function runClaimed(supabase: SupabaseClient, pi: Stripe.PaymentIntent, row: Row): Promise<ConfirmResult> {
  const finish = (fields: Record<string, unknown>) =>
    supabase
      .from('stripe_checkouts')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('payment_intent_id', pi.id)

  const booked = async (bookingId: string): Promise<ConfirmResult> => {
    await finish({ status: 'booked', booking_id: bookingId, error: null })
    const { error } = await supabase
      .from('bookings')
      .update({ policies_accepted_at: row.policies_accepted_at, policies_version: row.policies_version })
      .eq('stripe_payment_intent_id', pi.id)
    if (error) console.error('[stripe-checkout] no se guardó la aceptación', pi.id, error.message)
    if (row.cart_id) await markCart(row.cart_id, 'reservado', { bookingId }).catch(() => {})
    return { bookingId }
  }

  try {
    const existing = await findBookings(supabase, row)
    if (existing.state === 'complete') return await booked(existing.bookingId)
    if (existing.state === 'partial') {
      await finish({ status: 'failed', error: 'Reserva a medio crear' })
      await alertAdmin(pi, row, '⚠️ Revisa una reserva pagada', 'Un huésped pagó y su reserva quedó a medias (pueden faltar noches bloqueadas o el registro del pago). No se reembolsó nada: revísala en el calendario.')
      return { error: PENDING_ERROR }
    }

    const result = await book(supabase, pi, row)
    if (result.ok) return await booked(result.bookingId)

    // Las fechas ya no estaban libres (o algo más falló) — devolvemos el
    // dinero, el huésped no debe pagar por una reserva que no se concretó.
    const refunded = await refund(pi)
    await finish({ status: refunded ? 'refunded' : 'failed', error: result.error })
    await alertAdmin(
      pi,
      row,
      refunded ? 'Se devolvió un pago sin reserva' : '⚠️ Devuelve un pago a mano',
      refunded
        ? `Un huésped pagó, pero no se pudo crear su reserva y se le devolvió el dinero. Motivo: ${escapeHtml(result.error)} Conviene escribirle.`
        : `Un huésped pagó, no se pudo crear su reserva y el reembolso automático falló. Devuélvelo desde Stripe. Motivo: ${escapeHtml(result.error)}`
    )
    return { error: result.error }
  } catch (err) {
    // Falla inesperada (conexión, base de datos): no se reembolsa, se suelta
    // para que la revisión automática lo intente otra vez.
    const message = (err as Error).message
    console.error('[stripe-checkout]', pi.id, message)
    const gaveUp = row.attempts >= MAX_ATTEMPTS
    await finish({ status: gaveUp ? 'failed' : 'pending', claimed_at: null, error: message })
    if (gaveUp) await alertAdmin(pi, row, '⚠️ Pago sin reserva', `Un huésped pagó y no se pudo crear su reserva después de varios intentos (${escapeHtml(message)}). No se reembolsó nada: créala a mano o devuelve el pago.`)
    return { error: PENDING_ERROR }
  }
}

async function readRow(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase.from('stripe_checkouts').select('*').eq('payment_intent_id', id).maybeSingle()
  if (error) console.error('[stripe-checkout] no se pudo leer', id, error.message)
  return data as Row | null
}

/**
 * Confirma la reserva de un pago. `fallback` son los datos que manda el
 * navegador; solo se usan si el checkout no se pudo guardar antes de cobrar.
 */
export async function confirmStripeCheckout(paymentIntentId: string, fallback?: Checkout): Promise<ConfirmResult> {
  const pi = await getStripe().paymentIntents.retrieve(paymentIntentId)
  if (pi.status !== 'succeeded') return { error: 'El pago todavía no se confirma. Espera un momento e intenta de nuevo.' }

  const supabase = createServiceClient()
  let row = await readRow(supabase, pi.id)
  if (!row) {
    if (!fallback) return { error: 'Pago sin datos de reserva.' }
    const result = await book(supabase, pi, fallback)
    if (result.ok) return { bookingId: result.bookingId }
    await refund(pi)
    return { error: result.error }
  }

  // Esperar hasta ~30 s si otro proceso ya la está creando.
  for (let i = 0; i < 30 && row; i++) {
    if (row.status === 'booked' && row.booking_id) return { bookingId: row.booking_id }
    if (row.status === 'refunded') return { error: row.error ?? 'Tu cobro fue reembolsado.' }
    if (row.status === 'failed') return { error: PENDING_ERROR }
    if (row.status !== 'processing') {
      const now = new Date().toISOString()
      const { data: claimed } = await supabase
        .from('stripe_checkouts')
        .update({ status: 'processing', claimed_at: now, attempts: row.attempts + 1, updated_at: now })
        .eq('payment_intent_id', pi.id)
        .eq('status', row.status)
        .select('*')
      if (claimed?.length) return runClaimed(supabase, pi, claimed[0] as Row)
    }
    await new Promise((r) => setTimeout(r, 1000))
    row = await readRow(supabase, pi.id)
  }
  return { error: PENDING_ERROR }
}

/** Revisión automática: rescata pagos cobrados que se quedaron sin reserva. */
export async function recoverStripeCheckouts() {
  const supabase = createServiceClient()

  // Procesos que se murieron a medias: se sueltan para reintentar. Si alcanzó
  // a crear la reserva, findBookings la encuentra y no se duplica.
  const stale = new Date(Date.now() - STALE_MINUTES * 60_000).toISOString()
  await supabase.from('stripe_checkouts').update({ status: 'pending' }).eq('status', 'processing').lt('claimed_at', stale)

  const since = new Date(Date.now() - 7 * 86400_000).toISOString()
  const { data, error } = await supabase
    .from('stripe_checkouts')
    .select('payment_intent_id')
    .eq('status', 'pending')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw new Error(error.message)

  let recovered = 0
  for (const { payment_intent_id: id } of data ?? []) {
    try {
      const pi = await getStripe().paymentIntents.retrieve(id)
      if (pi.status === 'canceled') {
        await supabase.from('stripe_checkouts').update({ status: 'canceled' }).eq('payment_intent_id', id).eq('status', 'pending')
      } else if (pi.status === 'succeeded') {
        const r = await confirmStripeCheckout(id)
        if ('bookingId' in r) recovered++
      }
    } catch (err) {
      console.warn('[stripe-checkout] revisión', id, (err as Error).message)
    }
  }
  return { recovered }
}
