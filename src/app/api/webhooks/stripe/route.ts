// Webhook de Stripe — crea la reserva de un pago cobrado aunque el huésped
// haya cerrado la página (ver src/lib/stripe-checkout.ts). Es opcional: sin
// STRIPE_WEBHOOK_SECRET, la revisión de cada minuto de instrumentation.ts hace
// lo mismo, solo que un poco después.
import { NextResponse } from 'next/server'
import { getStripe } from '@/lib/stripe'
import { confirmStripeCheckout } from '@/lib/stripe-checkout'

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) {
    // Sin secreto configurado no podemos verificar que el evento venga
    // realmente de Stripe — mejor no procesar nada que confiar en un
    // webhook sin verificar.
    return NextResponse.json({ error: 'Webhook no configurado' }, { status: 501 })
  }

  const signature = req.headers.get('stripe-signature')
  const body = await req.text()

  const stripe = getStripe()
  let event
  try {
    event = stripe.webhooks.constructEvent(body, signature ?? '', secret)
  } catch (err) {
    return NextResponse.json({ error: `Firma inválida: ${(err as Error).message}` }, { status: 400 })
  }

  console.log(`[stripe webhook] ${event.type}`, event.id)
  if (event.type === 'payment_intent.succeeded') {
    const result = await confirmStripeCheckout(event.data.object.id)
    if ('error' in result) console.warn('[stripe webhook]', event.data.object.id, result.error)
  }

  return NextResponse.json({ received: true })
}
