import Link from 'next/link'
import { requirePartnerAccess, canSeeProperty, PARTNER_FEE_PCT } from '@/lib/partners'
import { createServiceClient } from '@/lib/supabase/service'
import { todayInMexicoStr } from '@/lib/dates'
import { isWeekendNight } from '@/lib/calendar'
import { partnerSetMinNightsByDay, partnerSetPricing } from '../../pricing-actions'
import PartnerPricing, { type PricingDay } from './PartnerPricing'

export const dynamic = 'force-dynamic'

const DAYS_AHEAD = 450

function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// Precios por noche y mínimo de noches por fecha, para cada cabaña del socio.
export default async function SocioPreciosPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const access = await requirePartnerAccess('can_edit_prices')
  const { partner } = access
  const { c } = await searchParams
  const service = createServiceClient()
  const { data: properties } = await service
    .from('properties')
    .select('id, name, partner_price_weekday, partner_price_weekend, min_nights, min_nights_by_day, partner_fee_pct')
    .eq('partner_id', partner.id)
    .neq('partner_state', 'removed')
    .order('name')

  const list = (properties ?? []).filter((p) => canSeeProperty(access, p.id as string))
  if (list.length === 0) {
    return (
      <div className="rounded-2xl border border-stone/15 bg-white p-6 text-center text-sm text-stone">
        Todavía no registras ninguna cabaña.{' '}
        <Link href="/socios/cabana/nueva" className="text-gold underline underline-offset-2">
          Registrar mi cabaña
        </Link>
      </div>
    )
  }
  const property = list.find((p) => p.id === c) ?? list[0]
  const id = property.id as string
  const today = todayInMexicoStr()
  const until = addDays(today, DAYS_AHEAD)

  const [{ data: overrides }, { data: mins }, { data: cal }, { data: blocked }] = await Promise.all([
    service.from('price_overrides').select('date, partner_price_mxn').eq('property_id', id).gte('date', today).lte('date', until),
    service.from('min_nights_overrides').select('date, min_nights').eq('property_id', id).gte('date', today).lte('date', until),
    service.from('calendar_days').select('date, min_nights').eq('property_id', id).gte('date', today).lte('date', until),
    service.from('blocked_dates').select('date').eq('property_id', id).gte('date', today).lte('date', until),
  ])

  const weekday = Number(property.partner_price_weekday ?? 0)
  const weekend = Number(property.partner_price_weekend ?? 0)
  const byDay = (property.min_nights_by_day ?? {}) as Record<string, number>
  const priceMap = new Map((overrides ?? []).filter((o) => o.partner_price_mxn != null).map((o) => [o.date as string, Number(o.partner_price_mxn)]))
  const minMap = new Map((mins ?? []).map((m) => [m.date as string, Number(m.min_nights)]))
  const calMin = new Map((cal ?? []).map((d) => [d.date as string, Number(d.min_nights)]))
  const blockedSet = new Set((blocked ?? []).map((b) => b.date as string))

  const days: PricingDay[] = []
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const date = addDays(today, i)
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay()
    const custom = priceMap.get(date)
    const customMin = minMap.get(date)
    days.push({
      date,
      price: custom ?? (isWeekendNight(date) ? weekend : weekday),
      customPrice: custom != null,
      minNights: customMin ?? calMin.get(date) ?? byDay[String(dow)] ?? Number(property.min_nights ?? 1),
      customMin: customMin != null,
      busy: blockedSet.has(date),
    })
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-navy-deep">Precios y mínimo de noches</h1>
        <p className="text-sm text-stone mt-1">
          Toca los días (o elige un periodo) y cambia tu precio por noche o el mínimo de noches solo para esas fechas: temporada alta,
          puentes, Navidad, ofertas entre semana… Siempre escribes <strong>tu</strong> precio; recibes ese precio menos el{' '}
          {Number(property.partner_fee_pct ?? PARTNER_FEE_PCT)}% de comisión. Tu precio normal y tu mínimo general se cambian en{' '}
          <Link href={`/socios/cabana/${id}`} className="text-gold underline underline-offset-2">
            los datos de tu cabaña
          </Link>
          .
        </p>
      </div>

      {list.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {list.map((p) => (
            <Link
              key={p.id}
              href={`/socios/precios?c=${p.id}`}
              className={`rounded-full border px-3 py-1.5 text-xs ${
                p.id === id ? 'border-navy-deep bg-navy-deep text-cream' : 'border-stone/25 bg-white text-navy-deep hover:border-gold'
              }`}
            >
              {p.name}
            </Link>
          ))}
        </div>
      )}

      <PartnerPricing
        key={id}
        propertyId={id}
        today={today}
        days={days}
        normal={{ weekday, weekend, minNights: Number(property.min_nights ?? 1) }}
        minByDay={byDay}
        feePct={Number(property.partner_fee_pct ?? PARTNER_FEE_PCT)}
        setPricing={partnerSetPricing}
        setMinByDay={partnerSetMinNightsByDay}
      />
    </div>
  )
}
