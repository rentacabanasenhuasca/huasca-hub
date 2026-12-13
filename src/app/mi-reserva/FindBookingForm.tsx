'use client'

import { useState, useTransition } from 'react'
import { requestBookingAccess } from './actions'

export default function FindBookingForm({ lang }: { lang: 'es' | 'en' }) {
  const en = lang === 'en'
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [pending, start] = useTransition()

  if (sent) {
    return (
      <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        {en
          ? 'If there is a booking with that email, we just sent you a link to see it. Check your inbox (and spam).'
          : 'Si hay una reserva con ese correo, te acabamos de mandar un link para verla. Revisa tu bandeja de entrada (y spam).'}
      </p>
    )
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        setErr(null)
        start(async () => {
          const r = await requestBookingAccess(email, lang)
          if (r.error) setErr(r.error)
          else setSent(true)
        })
      }}
      className="space-y-3"
    >
      <label className="block">
        <span className="mb-1 block text-sm text-stone">{en ? 'Email you used to book' : 'Correo con el que reservaste'}</span>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={en ? 'you@email.com' : 'tucorreo@ejemplo.com'}
          className="w-full rounded-lg border border-stone/30 bg-white px-3 py-2.5 text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold"
        />
      </label>
      {err && <p className="text-sm text-burnt-orange">{err}</p>}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-gold px-4 py-2.5 text-sm font-semibold text-navy-deep hover:bg-gold-light disabled:opacity-50"
      >
        {pending ? (en ? 'Sending…' : 'Enviando…') : en ? 'Send me the link' : 'Mandarme el link'}
      </button>
    </form>
  )
}
