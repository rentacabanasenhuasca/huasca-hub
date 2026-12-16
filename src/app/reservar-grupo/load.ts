// Carga y valida una reserva de varias cabañas juntas (2 o 3, del mismo
// sitio) y calcula el precio de cada una con el reparto de huéspedes. Lo usan
// la página de checkout y las acciones de pago (siempre se recalcula en el
// servidor; nunca se confía en montos del navegador).
import type { SupabaseClient } from '@supabase/supabase-js'
import { getBookingQuote, type QuoteProperty } from '@/lib/booking-quote'
import type { GuestCounts } from '@/lib/occupancy'
import { MAX_GROUP_CABINS, splitGuests } from '@/lib/group-split'
import { isUuid } from '@/lib/is-uuid'

export type GroupCabin = QuoteProperty & { host_id: string; name: string; slug: string; site_group: string | null }

export type GroupQuote =
  | { ok: false; error: string }
  | {
      ok: true
      cabins: GroupCabin[]
      split: GuestCounts[]
      totals: number[]
      total: number
      nights: number
    }

export async function loadGroupQuote(
  supabase: SupabaseClient,
  ids: string[],
  checkin: string,
  checkout: string,
  guests: GuestCounts
): Promise<GroupQuote> {
  const unique = [...new Set(ids)].filter(isUuid)
  if (unique.length < 2 || unique.length > MAX_GROUP_CABINS) return { ok: false, error: 'Elige de 2 a 3 cabañas.' }
  const { data } = await supabase
    .from('properties')
    .select(
      'id, host_id, name, slug, site_group, capacity, base_occupancy, max_children, max_infants, infants_count_toward_capacity, pet_friendly, weekday_price_mxn, weekend_price_mxn, extra_guest_fee_mxn, pet_fee_mxn, min_nights, booking_mode, status'
    )
    .in('id', unique)
  const cabins = unique.map((id) => (data ?? []).find((p) => p.id === id)).filter(Boolean) as (GroupCabin & {
    booking_mode: string | null
    status: string
  })[]
  if (cabins.length !== unique.length || cabins.some((c) => c.status !== 'published' || c.booking_mode === 'whatsapp')) {
    return { ok: false, error: 'Alguna de estas cabañas ya no está disponible en línea.' }
  }
  const site = cabins[0].site_group?.trim()
  if (!site || cabins.some((c) => c.site_group?.trim() !== site)) {
    return { ok: false, error: 'Estas cabañas no están en el mismo lugar.' }
  }
  const split = splitGuests(cabins, guests)
  if (!split) return { ok: false, error: 'No se pudo repartir a los huéspedes en estas cabañas.' }

  const totals: number[] = []
  let nights = 0
  for (let i = 0; i < cabins.length; i++) {
    const q = await getBookingQuote(supabase, cabins[i], checkin, checkout, split[i])
    if (!q.isFree) return { ok: false, error: `${cabins[i].name} ya no está libre en esas fechas.` }
    if (!q.minNightsOk) return { ok: false, error: `${cabins[i].name} pide mínimo ${q.minNightsRequired} noches en esas fechas.` }
    if (!q.fitsGuests || q.total <= 0) return { ok: false, error: `No se pudo calcular el precio de ${cabins[i].name}.` }
    totals.push(q.total)
    nights = q.nights.length
  }
  return { ok: true, cabins, split, totals, total: totals.reduce((s, x) => s + x, 0), nights }
}
