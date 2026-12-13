'use client'

import { useState, useTransition } from 'react'
import { resendConfirmation } from '../actions'

export default function ResendButton({ token, bookingId, lang }: { token: string; bookingId: string; lang: 'es' | 'en' }) {
  const en = lang === 'en'
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await resendConfirmation(token, bookingId, lang)
            setMsg(
              r.error
                ? { ok: false, text: r.error }
                : { ok: true, text: en ? 'Sent! Check your inbox (and spam).' : '¡Listo! Revisa tu bandeja (y spam).' }
            )
          })
        }
        className="rounded-full border border-stone/25 bg-white px-3.5 py-1.5 text-xs font-medium text-navy-deep hover:border-gold disabled:opacity-50"
      >
        {pending ? (en ? 'Sending…' : 'Enviando…') : en ? 'Email me my confirmation again' : 'Reenviarme mi confirmación'}
      </button>
      {msg && <p className={`mt-1.5 text-xs ${msg.ok ? 'text-emerald-700' : 'text-burnt-orange'}`}>{msg.text}</p>}
    </div>
  )
}
