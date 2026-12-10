'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

type Addon = {
  id: string
  name: string
  description: string | null
  unit: 'flat' | 'per_unit'
  min_quantity: number
  max_quantity: number
  price: number // precio del socio
  photo_url: string | null
}
type Result = { error: string | null; link?: string }

const btn = 'rounded-full border border-stone/25 bg-white px-3 py-1.5 text-xs font-medium text-navy-deep hover:border-gold disabled:opacity-40'

function money(n: number) {
  return `$${Math.round(n).toLocaleString('es-MX')}`
}

function ShareLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false)
  const text = `Hola, aquí puedes ver y pagar los extras de tu estancia: ${link}`
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <button
        type="button"
        className={btn}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link)
            setCopied(true)
            setTimeout(() => setCopied(false), 1800)
          } catch {
            window.prompt('Copia el link:', link)
          }
        }}
      >
        🔗 {copied ? 'Link copiado ✓' : 'Copiar link de pago'}
      </button>
      <a className={btn} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
        Mandar por WhatsApp
      </a>
    </div>
  )
}

export function PendingActions({ requestId, link, cancel }: { requestId: string; link: string; cancel: (id: string) => Promise<Result> }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ShareLink link={link} />
      <button
        type="button"
        disabled={pending}
        className={`${btn} mt-2 text-burnt-orange`}
        onClick={() => {
          if (!window.confirm('¿Cancelar este cobro? El link dejará de funcionar.')) return
          start(async () => {
            await cancel(requestId)
            router.refresh()
          })
        }}
      >
        Cancelar cobro
      </button>
    </div>
  )
}

function BookingExtrasForm({
  bookingId,
  addons,
  create,
}: {
  bookingId: string
  addons: Addon[]
  create: (bookingId: string, picks: { addonId: string; quantity: number }[]) => Promise<Result>
}) {
  const router = useRouter()
  const [qty, setQty] = useState<Record<string, number>>({})
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)

  const picks = addons.filter((a) => (qty[a.id] ?? 0) > 0).map((a) => ({ addonId: a.id, quantity: qty[a.id] }))
  const total = addons.reduce((s, a) => s + a.price * (qty[a.id] ?? 0), 0)

  function setQ(a: Addon, n: number) {
    const v = a.unit === 'flat' ? (n > 0 ? 1 : 0) : n <= 0 ? 0 : Math.min(a.max_quantity, Math.max(a.min_quantity, n))
    setQty((q) => ({ ...q, [a.id]: v }))
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-stone/15 bg-white divide-y divide-stone/10">
        {addons.map((a) => {
          const n = qty[a.id] ?? 0
          return (
            <div key={a.id} className="flex items-center gap-3 p-4">
              {a.photo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.photo_url} alt="" className="h-14 w-14 rounded-lg object-cover" />
              )}
              <div className="flex-1">
                <p className="text-sm font-medium text-navy-deep">{a.name}</p>
                <p className="text-xs text-stone">
                  Tu precio: {money(a.price)}
                  {a.unit === 'per_unit' ? ' c/u' : ''}
                </p>
              </div>
              {a.unit === 'flat' ? (
                <label className="flex items-center gap-2 text-sm text-navy-deep">
                  <input type="checkbox" checked={n > 0} onChange={(e) => setQ(a, e.target.checked ? 1 : 0)} className="h-4 w-4 accent-[#c9a227]" />
                  Agregar
                </label>
              ) : (
                <div className="flex items-center gap-2">
                  <button type="button" className={btn} onClick={() => setQ(a, n - 1 < a.min_quantity ? 0 : n - 1)} disabled={n === 0}>
                    −
                  </button>
                  <span className="w-6 text-center text-sm tabular-nums">{n}</span>
                  <button type="button" className={btn} onClick={() => setQ(a, n === 0 ? a.min_quantity : n + 1)} disabled={n >= a.max_quantity}>
                    +
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {picks.length > 0 && (
        <p className="text-sm text-navy-deep">
          Recibes <strong>{money(total)}</strong> completos por estos extras (sin comisión). Al huésped le llega un link para pagarlos con tarjeta.
        </p>
      )}
      {msg && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{msg}</p>}
      {link && (
        <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Listo. Le mandamos al huésped el link por correo. También puedes mandárselo tú:
          <ShareLink link={link} />
        </div>
      )}

      <button
        type="button"
        disabled={pending || picks.length === 0}
        onClick={() =>
          start(async () => {
            setMsg(null)
            const r = await create(bookingId, picks)
            if (r.error) setMsg(r.error)
            else {
              setLink(r.link ?? null)
              setQty({})
              router.refresh()
            }
          })
        }
        className="w-full rounded-lg bg-gold px-4 py-2.5 text-sm font-semibold text-navy-deep hover:bg-gold-light disabled:opacity-50"
      >
        {pending ? 'Creando…' : 'Crear cobro y mandar link al huésped'}
      </button>
    </div>
  )
}

export default BookingExtrasForm
