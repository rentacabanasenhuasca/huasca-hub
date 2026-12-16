'use server'

// Pago de varias cabañas juntas en un solo cobro de Stripe. Al confirmarse
// se crea una reserva por cabaña (con group_booking_id en común).
import { randomUUID } from 'crypto'
import { createServiceClient } from '@/lib/supabase/service'
import { getStripe } from '@/lib/stripe'
import type { GuestCounts } from '@/lib/occupancy'
import { finalizeBooking, type GuestInfo } from '../cabanas/[id]/reservar/booking-finalize'
import { loadGroupQuote } from './load'

type GroupParams = {
  ids: string[]
  checkin: string
  checkout: string
  guests: GuestCounts
  guestInfo: GuestInfo
}

function validGuest(g: GuestInfo) {
  return g.name?.trim().length >= 3 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.email ?? '') && (g.phone ?? '').replace(/\D/g, '').length >= 10
}

export async function createGroupPaymentIntent(params: GroupParams) {
  if (!validGuest(params.guestInfo)) return { error: 'Completa tu nombre, correo y teléfono (10 dígitos).' }
  const supabase = createServiceClient()
  const quote = await loadGroupQuote(supabase, params.ids, params.checkin, params.checkout, params.guests)
  if (!quote.ok) return { error: quote.error }

  const stripe = getStripe()
  const customer = await stripe.customers.create({
    name: params.guestInfo.name,
    email: params.guestInfo.email,
    phone: params.guestInfo.phone || undefined,
  })
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(quote.total * 100),
    currency: 'mxn',
    customer: customer.id,
    setup_future_usage: 'off_session',
    metadata: {
      kind: 'group_booking',
      property_ids: quote.cabins.map((c) => c.id).join(','),
      checkin: params.checkin,
      checkout: params.checkout,
      guest_name: params.guestInfo.name,
      guest_email: params.guestInfo.email,
    },
  })
  return { clientSecret: paymentIntent.client_secret, total: quote.total }
}

export async function finalizeGroupBooking(paymentIntentId: string, params: GroupParams) {
  const stripe = getStripe()
  const pi = await stripe.paymentIntents.retrieve(paymentIntentId)
  if (pi.status !== 'succeeded') return { error: 'El pago todavía no se confirma. Espera un momento e intenta de nuevo.' }

  const supabase = createServiceClient()
  const refund = async (error: string) => {
    try {
      await stripe.refunds.create({ payment_intent: pi.id })
    } catch {
      // Si el reembolso falla, se revisa a mano en Stripe.
    }
    return { error }
  }

  const quote = await loadGroupQuote(supabase, params.ids, params.checkin, params.checkout, params.guests)
  if (!quote.ok) return refund(`${quote.error} Tu cobro será reembolsado automáticamente.`)
  if (Math.round(quote.total * 100) !== pi.amount) return refund('El precio cambió mientras pagabas. Tu cobro será reembolsado automáticamente.')

  const groupId = randomUUID()
  const created: string[] = []
  for (let i = 0; i < quote.cabins.length; i++) {
    const cabin = quote.cabins[i]
    const result = await finalizeBooking(supabase, {
      property: cabin,
      hostId: cabin.host_id,
      checkin: params.checkin,
      checkout: params.checkout,
      guests: quote.split[i],
      guestInfo: params.guestInfo,
      provider: 'stripe',
      providerFields: {
        stripe_customer_id: typeof pi.customer === 'string' ? pi.customer : null,
        stripe_payment_method_id: typeof pi.payment_method === 'string' ? pi.payment_method : null,
        stripe_payment_intent_id: pi.id,
      },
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
      return refund(result.error)
    }
    created.push(result.bookingId)
  }
  return { bookingId: created[0] }
}
