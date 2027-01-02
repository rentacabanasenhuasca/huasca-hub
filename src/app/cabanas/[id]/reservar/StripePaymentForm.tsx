'use client'

import { useMemo, useState } from 'react'
import { loadStripe } from '@stripe/stripe-js'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import { useLang } from '@/components/LangProvider'

function InnerForm({ onConfirmed, onError }: { onConfirmed: (paymentIntentId: string) => void; onError: (msg: string) => void }) {
  const lang = useLang()
  const en = lang === 'en'
  const stripe = useStripe()
  const elements = useElements()
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!stripe || !elements) return
    setSubmitting(true)

    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
    })

    if (error) {
      onError(error.message ?? (en ? 'The payment could not be processed. Try another card.' : 'No se pudo procesar el pago. Intenta con otra tarjeta.'))
      setSubmitting(false)
      return
    }

    if (paymentIntent?.status === 'succeeded') {
      onConfirmed(paymentIntent.id)
    } else {
      onError(en ? 'The payment was not completed. Please try again.' : 'El pago no se completó. Intenta de nuevo.')
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* terms: 'never' apaga el texto legal que pone Stripe por default
          (sobre guardar la tarjeta para cargos futuros) — lo reemplazamos
          por la casilla obligatoria de políticas (PoliciesCheckbox) que se
          marca antes de llegar aquí; ese permiso está en /politicas. */}
      <PaymentElement options={{ terms: { card: 'never' } }} />
      <button
        type="submit"
        disabled={!stripe || submitting}
        className="w-full rounded-full bg-gold px-4 py-2.5 text-sm font-semibold text-navy-deep hover:bg-gold-light transition disabled:opacity-50"
      >
        {submitting ? (en ? 'Processing…' : 'Procesando…') : en ? 'Pay and confirm booking' : 'Pagar y confirmar reserva'}
      </button>
    </form>
  )
}

export default function StripePaymentForm({
  publishableKey,
  clientSecret,
  onConfirmed,
  onError,
}: {
  publishableKey: string
  clientSecret: string
  onConfirmed: (paymentIntentId: string) => void
  onError: (msg: string) => void
}) {
  const elementsLocale = useLang() === 'en' ? 'en' : 'es'
  const stripePromise = useMemo(() => loadStripe(publishableKey), [publishableKey])

  return (
    <Elements stripe={stripePromise} options={{ clientSecret, locale: elementsLocale }}>
      <InnerForm onConfirmed={onConfirmed} onError={onError} />
    </Elements>
  )
}
