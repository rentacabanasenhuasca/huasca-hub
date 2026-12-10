'use server'

// Precios y mínimo de noches por fecha para las cabañas de un socio — lo
// mismo que el anfitrión hace desde su calendario, pero en términos del
// socio: él escribe SU precio por noche y el sitio le suma el margen para el
// huésped (el socio nunca ve ese precio). Lo que se le paga sale de su precio
// de cada noche (ver trigger set_partner_payout + price_overrides.partner_price_mxn).
import { revalidatePath } from 'next/cache'
import { requirePartnerAccess, accessProperty, guestPrice, PARTNER_MARKUP_PCT } from '@/lib/partners'
import { createServiceClient } from '@/lib/supabase/service'
import { recomputeCalendarRange, isWeekendNight } from '@/lib/calendar'
import { todayInMexicoStr } from '@/lib/dates'

type Result = { error: string | null }
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export type PriceChange =
  | { kind: 'keep' }
  | { kind: 'reset' }
  | { kind: 'fixed'; value: number }
  | { kind: 'pct'; value: number }

export type MinChange = { kind: 'keep' } | { kind: 'reset' } | { kind: 'set'; value: number }

export async function partnerSetPricing(
  propertyId: string,
  dates: string[],
  price: PriceChange,
  min: MinChange
): Promise<Result> {
  const access = await requirePartnerAccess('can_edit_prices')
  const property = await accessProperty(access, propertyId)
  if (!property) return { error: 'Esa cabaña no es tuya.' }
  if (property.partner_state === 'removed') return { error: 'Esta cabaña fue quitada de la plataforma.' }

  const today = todayInMexicoStr()
  const clean = [...new Set(dates.filter((d) => DATE_RE.test(d) && d >= today))].sort()
  if (clean.length === 0) return { error: 'Selecciona al menos un día (de hoy en adelante).' }
  if (clean.length > 450) return { error: 'Demasiadas fechas a la vez.' }
  if (price.kind === 'keep' && min.kind === 'keep') return { error: 'Elige qué quieres cambiar: precio o mínimo de noches.' }

  const service = createServiceClient()
  const markup = Number(property.partner_markup_pct ?? PARTNER_MARKUP_PCT)
  const weekday = Number(property.partner_price_weekday ?? 0)
  const weekend = Number(property.partner_price_weekend ?? 0)

  if (price.kind === 'fixed') {
    const v = Math.round(Number(price.value))
    if (!Number.isFinite(v) || v < 300) return { error: 'El precio por noche debe ser de al menos $300.' }
    if (v > 200000) return { error: 'Ese precio se ve muy alto, revísalo.' }
    const rows = clean.map((date) => ({ property_id: propertyId, date, partner_price_mxn: v, price_mxn: guestPrice(v, markup) }))
    const { error } = await service.from('price_overrides').upsert(rows, { onConflict: 'property_id,date' })
    if (error) return { error: `No se pudo guardar el precio: ${error.message}` }
  } else if (price.kind === 'pct') {
    const pct = Number(price.value)
    if (!Number.isFinite(pct) || pct <= -90 || pct > 500) return { error: 'El porcentaje debe estar entre -89% y 500%.' }
    if (!weekday || !weekend) return { error: 'Primero pon tu precio normal en los datos de tu cabaña.' }
    const rows = clean.map((date) => {
      const base = isWeekendNight(date) ? weekend : weekday
      const v = Math.max(300, Math.round((base * (1 + pct / 100)) / 10) * 10)
      return { property_id: propertyId, date, partner_price_mxn: v, price_mxn: guestPrice(v, markup) }
    })
    const { error } = await service.from('price_overrides').upsert(rows, { onConflict: 'property_id,date' })
    if (error) return { error: `No se pudo guardar el precio: ${error.message}` }
  } else if (price.kind === 'reset') {
    // Solo quita los precios que puso el socio (no los ajustes del anfitrión).
    const { error } = await service
      .from('price_overrides')
      .delete()
      .eq('property_id', propertyId)
      .not('partner_price_mxn', 'is', null)
      .in('date', clean)
    if (error) return { error: `No se pudo quitar el precio: ${error.message}` }
  }

  if (min.kind === 'set') {
    const n = Math.round(Number(min.value))
    if (!Number.isFinite(n) || n < 1 || n > 30) return { error: 'El mínimo de noches va de 1 a 30.' }
    const rows = clean.map((date) => ({ property_id: propertyId, date, min_nights: n }))
    const { error } = await service.from('min_nights_overrides').upsert(rows, { onConflict: 'property_id,date' })
    if (error) return { error: `No se pudo guardar el mínimo de noches: ${error.message}` }
  } else if (min.kind === 'reset') {
    const { error } = await service.from('min_nights_overrides').delete().eq('property_id', propertyId).in('date', clean)
    if (error) return { error: `No se pudo quitar el mínimo de noches: ${error.message}` }
  }

  await recomputeCalendarRange(service, [propertyId], clean[0], clean[clean.length - 1])
  revalidatePath('/socios/precios')
  revalidatePath('/admin/calendario')
  revalidatePath('/')
  return { error: null }
}

// Mínimo de noches según el día de llegada (ej. viernes y sábado = 2). Los
// días vacíos usan el mínimo general de la cabaña.
export async function partnerSetMinNightsByDay(propertyId: string, byDay: Record<string, number | null>): Promise<Result> {
  const access = await requirePartnerAccess('can_edit_prices')
  const property = await accessProperty(access, propertyId)
  if (!property) return { error: 'Esa cabaña no es tuya.' }

  const clean: Record<string, number> = {}
  for (const k of ['0', '1', '2', '3', '4', '5', '6']) {
    const v = byDay[k]
    if (v == null) continue
    const n = Math.round(Number(v))
    if (!Number.isFinite(n) || n < 1 || n > 30) return { error: 'El mínimo de noches va de 1 a 30.' }
    clean[k] = n
  }
  const service = createServiceClient()
  const { error } = await service
    .from('properties')
    .update({ min_nights_by_day: clean, updated_at: new Date().toISOString() })
    .eq('id', propertyId)
  if (error) return { error: `No se pudo guardar: ${error.message}` }

  const today = todayInMexicoStr()
  const end = new Date(`${today}T00:00:00Z`)
  end.setUTCDate(end.getUTCDate() + 450)
  await recomputeCalendarRange(service, [propertyId], today, end.toISOString().slice(0, 10))
  revalidatePath('/socios/precios')
  revalidatePath('/')
  return { error: null }
}
