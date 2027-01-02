'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLang } from '@/components/LangProvider'
import { withLang, errorText } from '@/lib/i18n'
import type { GuestCounts } from '@/lib/occupancy'
import PoliciesCheckbox from '@/components/PoliciesCheckbox'
import StripePaymentForm from '../cabanas/[id]/reservar/StripePaymentForm'
import { createGroupPaymentIntent, finalizeGroupBooking } from './actions'

const input = 'w-full rounded-lg border border-stone/30 bg-white px-3 py-2.5 text-navy-deep focus:outline-none focus:ring-2 focus:ring-gold'

export default function GroupCheckoutClient({
  ids,
  checkin,
  checkout,
  guests,
  total,
  publishableKey,
}: {
  ids: string[]
  checkin: string
  checkout: string
  guests: GuestCounts
  total: number
  publishableKey: string
}) {
  const lang = useLang()
  const en = lang === 'en'
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [policiesAck, setPoliciesAck] = useState(false)
  const [busy, setBusy] = useState(false)

  const params = () => ({
    ids,
    checkin,
    checkout,
    guests,
    guestInfo: { name: name.trim(), email: email.trim(), phone: phone.trim(), notes: notes.trim() || undefined, lang },
  })

  return (
    <div className="rounded-2xl border border-stone/15 bg-white p-5 space-y-4">
      <h2 className="font-medium text-navy-deep">{en ? 'Your details' : 'Tus datos'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <input className={input} placeholder={en ? 'Full name' : 'Nombre completo'} value={name} onChange={(e) => setName(e.target.value)} disabled={!!clientSecret} />
        <input className={input} type="email" placeholder={en ? 'Email' : 'Correo'} value={email} onChange={(e) => setEmail(e.target.value)} disabled={!!clientSecret} />
        <input className={input} type="tel" placeholder={en ? 'Phone (10 digits)' : 'Teléfono (10 dígitos)'} value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!!clientSecret} />
        <input className={input} placeholder={en ? 'Notes (optional)' : 'Comentarios (opcional)'} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!!clientSecret} />
      </div>
      <PoliciesCheckbox checked={policiesAck} onChange={setPoliciesAck} disabled={!!clientSecret} />
      {err && <p className="text-sm text-burnt-orange">{err}</p>}
      {!clientSecret ? (
        <button
          type="button"
          disabled={busy || !policiesAck}
          onClick={async () => {
            setErr(null)
            setBusy(true)
            const r = await createGroupPaymentIntent(params(), policiesAck)
            setBusy(false)
            if ('error' in r && r.error) setErr(errorText(lang, r.error))
            else if (r.clientSecret) setClientSecret(r.clientSecret)
          }}
          className="w-full rounded-full bg-gold px-4 py-3 text-sm font-semibold text-navy-deep hover:bg-gold-light disabled:opacity-50"
        >
          {busy ? (en ? 'One moment…' : 'Un momento…') : `${en ? 'Continue to payment' : 'Continuar al pago'} · $${Math.round(total).toLocaleString('es-MX')} MXN`}
        </button>
      ) : (
        <StripePaymentForm
          publishableKey={publishableKey}
          clientSecret={clientSecret}
          onError={(m) => setErr(m)}
          onConfirmed={async (piId) => {
            const r = await finalizeGroupBooking(piId, params())
            if ('error' in r && r.error) setErr(errorText(lang, r.error))
            else if ('bookingId' in r) router.push(withLang(lang, `/reserva-confirmada?bookingId=${r.bookingId}`))
          }}
        />
      )}
    </div>
  )
}
