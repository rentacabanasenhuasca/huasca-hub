'use client'

import { useEffect, useState } from 'react'
import { checkSiteConflictsAction, type SiteConflictInfo } from '@/lib/site-actions'

function fmtKm(km: number, en: boolean) {
  const txt = km < 1 ? `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m` : `${km.toFixed(1)} km`
  return en ? `${txt} away` : `a ${txt}`
}

/**
 * Aviso antes de pagar: si el huésped (mismo correo y teléfono) ya tiene otra
 * cabaña reservada en esas fechas en OTRO lugar, se lo decimos claro, porque
 * pasaba que rentaban dos pensando que estaban juntas.
 */
export default function SiteConflictNotice({
  propertyId,
  checkin,
  checkout,
  email,
  phone,
  en,
  searchHref,
}: {
  propertyId: string
  checkin: string
  checkout: string
  email: string
  phone: string
  en: boolean
  searchHref: string
}) {
  const [info, setInfo] = useState<SiteConflictInfo | null>(null)

  useEffect(() => {
    const digits = phone.replace(/\D/g, '')
    if (!/^\S+@\S+\.\S+$/.test(email.trim()) || digits.length < 10) {
      setInfo(null)
      return
    }
    let cancelled = false
    const id = window.setTimeout(async () => {
      try {
        const res = await checkSiteConflictsAction({ propertyId, checkin, checkout, email, phone })
        if (!cancelled) setInfo(res)
      } catch {
        // Si falla la revisión no bloqueamos la reserva.
      }
    }, 700)
    return () => {
      cancelled = true
      window.clearTimeout(id)
    }
  }, [propertyId, checkin, checkout, email, phone])

  if (!info || info.conflicts.length === 0) return null
  const here = info.thisSite

  return (
    <div className="rounded-xl border border-burnt-orange/40 bg-burnt-orange/10 px-4 py-3 text-sm text-navy-deep" role="alert">
      <p className="font-semibold">
        {en ? '⚠️ Heads up: these cabins are not in the same place' : '⚠️ Ojo: estas cabañas no están en el mismo lugar'}
      </p>
      {info.conflicts.map((c, i) => (
        <p key={i} className="mt-1">
          {en ? 'You already booked ' : 'Ya tienes reservada '}
          <strong>{c.propertyName}</strong>
          {en ? ` (${c.checkIn} → ${c.checkOut}), which is at ` : ` (${c.checkIn} → ${c.checkOut}), que está en `}
          <strong>{c.site ?? (en ? 'another place' : 'otro lugar')}</strong>
          {c.km != null ? `, ${fmtKm(c.km, en)}` : ''}
          {here ? (en ? ` from this cabin (${here}).` : ` de esta cabaña (${here}).`) : '.'}
        </p>
      ))}
      <p className="mt-1">
        {en
          ? 'If you want to stay together, choose a cabin in the same place as your other booking.'
          : 'Si quieren estar juntos, elige una cabaña en el mismo lugar que tu otra reserva.'}{' '}
        <a href={searchHref} className="font-semibold underline underline-offset-2">
          {en ? 'See available cabins' : 'Ver cabañas disponibles'}
        </a>
      </p>
    </div>
  )
}
