'use server'

import { createServiceClient } from '@/lib/supabase/service'
import { getStripe } from '@/lib/stripe'
import {
  getMercadoPagoPaymentClient,
  getMercadoPagoCustomerClient,
  getMercadoPagoCustomerCardClient,
  getMercadoPagoRefundClient,
} from '@/lib/mercadopago'
import { getBookingQuote } from '@/lib/booking-quote'
import type { GuestCounts } from '@/lib/occupancy'
import { resolveAddons } from '@/lib/addons'
import { resolveDiscountCode } from '@/lib/discounts'
import { confirmStripeCheckout, loadProperty, saveStripeCheckout, type SingleCheckoutParams } from '@/lib/stripe-checkout'
import { POLICIES_REQUIRED_ERROR } from '@/lib/policies'
import { finalizeBooking } from './booking-finalize'

type CheckoutParams = SingleCheckoutParams

// Valida un código de descuento y devuelve cuánto se descontaría, para que
// el checkout pueda mostrarlo ANTES de pagar. El cobro real vuelve a
// validar todo esto de cero (aquí y otra vez al confirmar la reserva) —
// esta función es solo para la vista previa en la UI.
export async function validateDiscountCodeAction(
  propertyId: string,
  checkin: string,
  checkout: string,
  guests: GuestCounts,
  code: string
) {
  const supabase = createServiceClient()
  const property = await loadProperty(propertyId)
  const quote = await getBookingQuote(supabase, property, checkin, checkout, guests)

  if (!quote.isFree || !quote.fitsGuests || !quote.minNightsOk) {
    return { error: 'Estas fechas ya no están disponibles.' }
  }

  const result = await resolveDiscountCode(supabase, property.host_id, propertyId, checkin, quote.nights.length, quote.total, code)
  if (!result.valid) return { error: result.error }

  return { discountAmount: result.discountAmount, code: result.code, description: result.description }
}

// ----------------------------------------------------------------------------
// Stripe
// ----------------------------------------------------------------------------

export async function createStripePaymentIntent(params: CheckoutParams, opts: { policiesAccepted: boolean; cartId?: string }) {
  if (opts?.policiesAccepted !== true) return { error: POLICIES_REQUIRED_ERROR }
  const supabase = createServiceClient()
  const property = await loadProperty(params.propertyId)
  const quote = await getBookingQuote(supabase, property, params.checkin, params.checkout, params.guests)

  if (!quote.isFree) return { error: 'Estas fechas ya no están disponibles.' }
  if (!quote.fitsGuests) return { error: 'El número de huéspedes no cabe en esta cabaña.' }
  if (!quote.minNightsOk) return { error: `Estas fechas requieren mínimo ${quote.minNightsRequired} noches.` }
  if (quote.total <= 0) return { error: 'No se pudo calcular el precio de la reserva.' }

  const addons = await resolveAddons(supabase, property.host_id, params.propertyId, params.addonSelections ?? [], {
    checkin: params.checkin,
  })
  if (addons.missing.length > 0) return { error: `Falta completar los datos del extra — ${addons.missing[0]}.` }

  let discountAmount = 0
  if (params.discountCode) {
    const discountResult = await resolveDiscountCode(
      supabase,
      property.host_id,
      params.propertyId,
      params.checkin,
      quote.nights.length,
      quote.total,
      params.discountCode
    )
    if (!discountResult.valid) return { error: discountResult.error }
    discountAmount = discountResult.discountAmount
  }

  const chargeTotal = quote.total - discountAmount + addons.total

  const stripe = getStripe()

  const customer = await stripe.customers.create({
    name: params.guestInfo.name,
    email: params.guestInfo.email,
    phone: params.guestInfo.phone || undefined,
  })

  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(chargeTotal * 100),
    currency: 'mxn',
    customer: customer.id,
    // Guarda el método de pago para poder cobrar depósitos por daños después,
    // fuera de la sesión del huésped (sin pedirle la tarjeta de nuevo).
    setup_future_usage: 'off_session',
    metadata: {
      property_id: params.propertyId,
      checkin: params.checkin,
      checkout: params.checkout,
      guest_name: params.guestInfo.name,
      guest_email: params.guestInfo.email,
    },
  })

  // Desde aquí el servidor puede crear la reserva aunque el huésped cierre la página.
  await saveStripeCheckout(paymentIntent.id, { kind: 'single', params }, opts.cartId)

  return {
    clientSecret: paymentIntent.client_secret,
    total: chargeTotal,
  }
}

export async function finalizeStripeBooking(paymentIntentId: string, params: CheckoutParams) {
  return confirmStripeCheckout(paymentIntentId, { kind: 'single', params })
}

// ----------------------------------------------------------------------------
// Mercado Pago
// ----------------------------------------------------------------------------

type MercadoPagoParams = CheckoutParams & {
  token: string
  paymentMethodId: string
  issuerId?: string
  installments: number
}

// Mercado Pago lanza excepciones (en vez de regresar un status) cuando su API
// responde con error — p. ej. datos del pagador inválidos o un token vencido.
// Si la excepción llegaba hasta el navegador, la pantalla de pago se quedaba
// "Procesando…" para siempre. Aquí la atrapamos y regresamos un error legible.
function mercadoPagoErrorText(err: unknown): string {
  const e = err as { message?: string; cause?: unknown; error?: string; status?: number }
  const cause = Array.isArray(e?.cause) ? (e.cause as { description?: string; code?: string | number }[]) : []
  const detail = cause.map((c) => c.description || String(c.code ?? '')).filter(Boolean).join('; ')
  return [e?.message, detail].filter(Boolean).join(' — ') || 'error desconocido'
}

export async function createMercadoPagoPayment(params: MercadoPagoParams) {
  try {
    return await createMercadoPagoPaymentInner(params)
  } catch (err) {
    console.error('[mercadopago] createMercadoPagoPayment falló:', err)
    return {
      error: `Mercado Pago no pudo procesar el pago (${mercadoPagoErrorText(err)}). Intenta de nuevo o paga con tarjeta (Stripe).`,
    }
  }
}

async function createMercadoPagoPaymentInner(params: MercadoPagoParams) {
  const supabase = createServiceClient()
  const property = await loadProperty(params.propertyId)
  const quote = await getBookingQuote(supabase, property, params.checkin, params.checkout, params.guests)

  if (!quote.isFree) return { error: 'Estas fechas ya no están disponibles.' }
  if (!quote.fitsGuests) return { error: 'El número de huéspedes no cabe en esta cabaña.' }
  if (!quote.minNightsOk) return { error: `Estas fechas requieren mínimo ${quote.minNightsRequired} noches.` }
  if (quote.total <= 0) return { error: 'No se pudo calcular el precio de la reserva.' }

  const addons = await resolveAddons(supabase, property.host_id, params.propertyId, params.addonSelections ?? [], {
    checkin: params.checkin,
  })
  if (addons.missing.length > 0) return { error: `Falta completar los datos del extra — ${addons.missing[0]}.` }

  let mpDiscountAmount = 0
  if (params.discountCode) {
    const discountResult = await resolveDiscountCode(
      supabase,
      property.host_id,
      params.propertyId,
      params.checkin,
      quote.nights.length,
      quote.total,
      params.discountCode
    )
    if (!discountResult.valid) return { error: discountResult.error }
    mpDiscountAmount = discountResult.discountAmount
  }

  const chargeTotal = quote.total - mpDiscountAmount + addons.total

  const customerClient = getMercadoPagoCustomerClient()
  const cardClient = getMercadoPagoCustomerCardClient()
  const paymentClient = getMercadoPagoPaymentClient()

  // Mercado Pago no deja crear dos customers con el mismo email — si el
  // huésped ya reservó antes, reusamos su customer existente.
  //
  // El customer solo sirve para guardar la tarjeta (depósitos por daños). Si
  // la cuenta/aplicación de Mercado Pago no tiene permiso para la API de
  // clientes ("At least one policy returned UNAUTHORIZED"), NO bloqueamos la
  // reserva: cobramos sin customer y simplemente no se guarda la tarjeta.
  let customerId: string | null = null
  try {
    const existing = await customerClient.search({ options: { email: params.guestInfo.email } })
    const found = existing.results?.[0]
    if (found?.id) {
      customerId = found.id
    } else {
      const created = await customerClient.create({
        body: {
          email: params.guestInfo.email,
          first_name: params.guestInfo.name,
        },
      })
      customerId = created.id ?? null
    }
  } catch (err) {
    console.error('[mercadopago] no se pudo buscar/crear el customer, se cobra sin él:', err)
    customerId = null
  }

  const payment = await paymentClient.create({
    body: {
      transaction_amount: Math.round(chargeTotal * 100) / 100,
      token: params.token,
      description: `Reserva ${params.propertyId}`,
      installments: params.installments,
      payment_method_id: params.paymentMethodId,
      issuer_id: params.issuerId ? Number(params.issuerId) : undefined,
      capture: true,
      payer: customerId
        ? { type: 'customer', id: customerId, email: params.guestInfo.email }
        : { email: params.guestInfo.email },
    },
  })

  if (payment.status !== 'approved') {
    return {
      error:
        payment.status === 'in_process' || payment.status === 'pending'
          ? 'Tu banco está revisando el pago. Intenta con otra tarjeta o método.'
          : `El pago fue rechazado (${payment.status_detail ?? payment.status}). Intenta con otra tarjeta.`,
    }
  }

  // Guarda la tarjeta en el customer para poder cobrar depósitos por daños
  // después, sin pedirle la tarjeta de nuevo.
  let cardId: string | null = null
  try {
    if (customerId) {
      const savedCard = await cardClient.create({ customerId, body: { token: params.token } })
      cardId = savedCard.id ?? null
    }
  } catch {
    // Si falla el guardado de la tarjeta no cancelamos la reserva — el pago
    // ya se cobró correctamente, solo no habrá tarjeta guardada para
    // depósitos futuros.
  }

  const result = await finalizeBooking(supabase, {
    property,
    hostId: property.host_id,
    checkin: params.checkin,
    checkout: params.checkout,
    guests: params.guests,
    guestInfo: params.guestInfo,
    provider: 'mercadopago',
    providerFields: {
      mp_customer_id: customerId,
      mp_card_id: cardId,
      mp_payment_id: String(payment.id),
    },
    totalCharged: payment.transaction_amount ?? chargeTotal,
    addonItems: addons.items,
    discountCode: params.discountCode,
  })

  if (!result.ok) {
    try {
      const refundClient = getMercadoPagoRefundClient()
      await refundClient.create({ payment_id: String(payment.id) })
    } catch {
      // Si el reembolso también falla, Christian tendrá que revisarlo a mano
      // en el panel de Mercado Pago.
    }
    return { error: result.error }
  }

  return { bookingId: result.bookingId }
}
