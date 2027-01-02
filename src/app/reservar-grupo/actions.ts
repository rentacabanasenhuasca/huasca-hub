'use server'

// Pago de varias cabañas juntas en un solo cobro de Stripe. Al confirmarse
// se crea una reserva por cabaña (con group_booking_id en común).
import { createServiceClient } from '@/lib/supabase/service'
import { getStripe } from '@/lib/stripe'
import { confirmStripeCheckout, saveStripeCheckout, type GroupCheckoutParams } from '@/lib/stripe-checkout'
import { POLICIES_REQUIRED_ERROR } from '@/lib/policies'
import type { GuestInfo } from '../cabanas/[id]/reservar/booking-finalize'
import { loadGroupQuote } from './load'

function validGuest(g: GuestInfo) {
  return g.name?.trim().length >= 3 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.email ?? '') && (g.phone ?? '').replace(/\D/g, '').length >= 10
}

export async function createGroupPaymentIntent(params: GroupCheckoutParams, policiesAccepted: boolean) {
  if (policiesAccepted !== true) return { error: POLICIES_REQUIRED_ERROR }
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
  await saveStripeCheckout(paymentIntent.id, { kind: 'group', params })
  return { clientSecret: paymentIntent.client_secret, total: quote.total }
}

export async function finalizeGroupBooking(paymentIntentId: string, params: GroupCheckoutParams) {
  return confirmStripeCheckout(paymentIntentId, { kind: 'group', params })
}
