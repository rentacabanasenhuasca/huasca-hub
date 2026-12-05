'use client'

import { useState, useTransition } from 'react'
import { sendBirthdaySampleToMe } from './actions'

export default function SampleButton() {
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMsg(null)
            const r = await sendBirthdaySampleToMe()
            setMsg(r.error ? r.error : `Listo, revisa ${r.to}.`)
          })
        }
        className="rounded-lg border border-navy-deep/30 px-3 py-1.5 text-xs font-medium text-navy-deep hover:bg-navy-deep/5 disabled:opacity-50"
      >
        {pending ? 'Enviando…' : 'Mandarme un correo de muestra'}
      </button>
      {msg && <span className="text-xs text-stone">{msg}</span>}
    </span>
  )
}
