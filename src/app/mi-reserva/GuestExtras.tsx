'use client'

import { useState, useTransition } from 'react'
import { createGuestExtras } from '../actions'

type Addon = {
  id: string
  name: string
  description: string | null
  unit: 'flat' | 'per_unit'
  min_quantity: number
  max_quantity: number
  price: number
  photo_url: string | null
}

const btn = 'h-8 w-8 rounded-full border border-stone/25 bg-white text-navy-deep hover:border-gold disabled:opacity-40'

export default function GuestExtras({ token, bookingId, addons, lang }: { token: string; bookingId: string; addons: Addon[]; lang: 'es' | 'en' }) {
  const en = lang === 'en'
  const [qty, setQty] = useState<Record<string, number>>({})
  const [err, setErr] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const money = (n: number) => `$${Math.round(n).toLocaleString(en ? 'en-US' : 'es-MX')}`
  const total = addons.reduce((s, a) => s + a.price * (qty[a.id] ?? 0), 0)
  const picks = addons.filter((a) => (qty[a.id] ?? 0) > 0).map((a) => ({ addonId: a.id, quantity: qty[a.id] }))
  const setQ = (a: Addon, n: number) =>
    setQty((q) => ({ ...q, [a.id]: a.unit === 'flat' ? (n > 0 ? 1 : 0) : n <= 0 ? 0 : Math.min(a.max_quantity, Math.max(a.min_quantity, n)) }))

  return (
    <div className="rounded-2xl bg-cream/60 p-4 space-y-3">
      <div>
        <p className="font-medium text-navy-deep">{en ? 'Make your stay even better' : 'Haz tu estancia todavía mejor'}</p>
        <p className="text-xs text-stone">{en ? 'Add extras to your booking and pay by card.' : 'Agrega extras a tu reserva y págalos con tarjeta.'}</p>
      </div>
      <ul className="space-y-2">
        {addons.map((a) => {
          const n = qty[a.id] ?? 0
          return (
            <li key={a.id} className="flex items-center gap-3 rounded-xl bg-white p-2.5">
              {a.photo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.photo_url} alt="" className="h-12 w-12 rounded-lg object-cover" />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-navy-deep">{a.name}</p>
                <p className="text-xs text-stone">
                  {money(a.price)}
                  {a.unit === 'per_unit' ? (en ? ' each' : ' c/u') : ''}
                </p>
              </div>
              {a.unit === 'flat' ? (
                <label className="flex items-center gap-2 text-sm text-navy-deep">
                  <input type="checkbox" checked={n > 0} onChange={(e) => setQ(a, e.target.checked ? 1 : 0)} className="h-4 w-4 accent-[#c9a227]" />
                  {en ? 'Add' : 'Agregar'}
                </label>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button type="button" className={btn} onClick={() => setQ(a, n - 1 < a.min_quantity ? 0 : n - 1)} disabled={n === 0} aria-label="−">
                    −
                  </button>
                  <span className="w-5 text-center text-sm tabular-nums">{n}</span>
                  <button type="button" className={btn} onClick={() => setQ(a, n === 0 ? a.min_quantity : n + 1)} disabled={n >= a.max_quantity} aria-label="+">
                    +
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {err && <p className="text-sm text-burnt-orange">{err}</p>}
      {picks.length > 0 && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setErr(null)
              const r = await createGuestExtras(token, bookingId, picks, lang)
              if (r.error || !r.payUrl) setErr(r.error ?? 'Error')
              else window.location.href = r.payUrl
            })
          }
          className="w-full rounded-full bg-gold px-4 py-2.5 text-sm font-semibold text-navy-deep hover:bg-gold-light disabled:opacity-50"
        >
          {pending ? (en ? 'One moment…' : 'Un momento…') : `${en ? 'Add and pay' : 'Agregar y pagar'} ${money(total)} MXN`}
        </button>
      )}
    </div>
  )
}
