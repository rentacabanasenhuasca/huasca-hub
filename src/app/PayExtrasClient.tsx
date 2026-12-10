'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { loadStripe } from '@stripe/stripe-js'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import { useLang } from '@/components/LangProvider'
import { errorText } from '@/lib/i18n'
import { finalizeExtrasPayment, startExtrasPayment } from '../actions'

function Inner({ token }: { token: string }) {
  const lang = useLang()
  const en = lang === 'en'
  const stripe = useStripe()
  const elements = useElements()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function pay(e: React.FormEvent) {
    e.preventDefault()
    if (!stripe || !elements) return
    setBusy(true)
    setMsg(null)
    const { error, paymentIntent } = await stripe.confirmPayment({ elements, redirect: 'if_required' })
    if (error || paymentIntent?.status !== 'succeeded') {
      setMsg(error?.message ?? (en ? 'The payment was not completed. Please try again.' : 'El pago no se completó. Intenta de nuevo.'))
      setBusy(false)
      return
    }
    const r = await finalizeExtrasPayment(token, paymentIntent.id)
    if (r.error) {
      setMsg(errorText(lang, r.error))
      setBusy(false)
      return
    }
    router.refresh()
  }

  return (
    <form onSubmit={pay} className="space-y-4">
      <PaymentElement />
      {msg && <p className="text-sm text-burnt-orange">{msg}</p>}
      <button
        type="submit"
        disabled={!stripe || busy}
        className="w-full rounded-full bg-gold px-4 py-2.5 text-sm font-semibold text-navy-deep hover:bg-gold-light disabled:opacity-50"
      >
        {busy ? (en ? 'Processing…' : 'Procesando…') : en ? 'Pay extras' : 'Pagar extras'}
      </button>
    </form>
  )
}

export default function PayExtrasClient({ token, publishableKey }: { token: string; publishableKey: string }) {
  const lang = useLang()
  const en = lang === 'en'
  const stripePromise = useMemo(() => loadStripe(publishableKey), [publishableKey])
  const [secret, setSecret] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  if (!secret) {
    return (
      <div className="space-y-2">
        {err && <p className="text-sm text-burnt-orange">{err}</p>}
        <button
          type="button"
          disabled={loading}
          onClick={async () => {
            setLoading(true)
            const r = await startExtrasPayment(token)
            setLoading(false)
            if (r.error || !r.clientSecret) setErr(errorText(lang, r.error ?? 'No se pudo iniciar el pago.'))
            else setSecret(r.clientSecret)
          }}
          className="w-full rounded-full bg-gold px-4 py-2.5 text-sm font-semibold text-navy-deep hover:bg-gold-light disabled:opacity-50"
        >
          {loading ? (en ? 'Loading…' : 'Cargando…') : en ? 'Pay by card' : 'Pagar con tarjeta'}
        </button>
      </div>
    )
  }
  return (
    <Elements stripe={stripePromise} options={{ clientSecret: secret, locale: en ? 'en' : 'es' }}>
      <Inner token={token} />
    </Elements>
  )
}
