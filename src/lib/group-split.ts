// Reservar varias cabañas juntas (para dividir un grupo grande): cómo se
// reparte la gente entre las cabañas y qué combinaciones se ofrecen. Solo se
// combinan cabañas del mismo sitio (properties.site_group).
import type { GuestCounts, OccupancyProperty } from '@/lib/occupancy'
import { fitsProperty, occupantsFor } from '@/lib/occupancy'

export const MAX_GROUP_CABINS = 3

export type SplitProperty = OccupancyProperty & { id: string; extra_guest_fee_mxn?: number | null }

/**
 * Reparte a los huéspedes entre las cabañas: al menos un adulto en cada una,
 * primero hasta la ocupación base de cada cabaña (lo que no cobra extra) y
 * luego hasta su capacidad, empezando por la de menor cargo por persona
 * extra. Mascotas, todas a la primera cabaña que las acepta. Regresa null si
 * no se puede.
 */
export function splitGuests(props: SplitProperty[], guests: GuestCounts): GuestCounts[] | null {
  const n = props.length
  if (n === 0 || guests.adults < n) return null
  const alloc: GuestCounts[] = props.map(() => ({ adults: 1, children: 0, infants: 0, pets: 0 }))
  let adults = guests.adults - n
  let children = guests.children

  const people = (i: number) => occupantsFor(props[i], alloc[i])
  const place = (i: number, limit: number) => {
    while (people(i) < limit && (adults > 0 || children > 0)) {
      if (adults > 0) {
        alloc[i].adults++
        adults--
      } else {
        const maxC = props[i].max_children
        if (maxC != null && alloc[i].children >= maxC) break
        alloc[i].children++
        children--
      }
    }
  }
  // 1) Hasta la ocupación base (de la más grande a la más chica).
  const byCapacity = props.map((_, i) => i).sort((a, b) => props[b].capacity - props[a].capacity)
  for (const i of byCapacity) place(i, Math.min(props[i].base_occupancy, props[i].capacity))
  // 2) Hasta la capacidad, primero donde la persona extra cuesta menos.
  const byFee = props.map((_, i) => i).sort((a, b) => Number(props[a].extra_guest_fee_mxn ?? 0) - Number(props[b].extra_guest_fee_mxn ?? 0))
  for (const i of byFee) place(i, props[i].capacity)
  if (adults > 0 || children > 0) return null

  // Bebés: donde quepan.
  for (let k = 0; k < guests.infants; k++) {
    const i = props.findIndex(
      (p, idx) =>
        (p.max_infants == null || alloc[idx].infants < p.max_infants) &&
        (!p.infants_count_toward_capacity || people(idx) < p.capacity)
    )
    if (i < 0) return null
    alloc[i].infants++
  }
  // Mascotas: todas a la primera cabaña que las acepta.
  if (guests.pets > 0) {
    const i = props.findIndex((p) => p.pet_friendly)
    if (i < 0) return null
    alloc[i].pets = guests.pets
  }
  return alloc.every((g, i) => fitsProperty(props[i], g)) ? alloc : null
}

/** Todas las combinaciones de 2 a `max` elementos. */
export function combinations<T>(items: T[], max = MAX_GROUP_CABINS): T[][] {
  const out: T[][] = []
  const rec = (start: number, acc: T[]) => {
    if (acc.length >= 2) out.push([...acc])
    if (acc.length === max) return
    for (let i = start; i < items.length; i++) rec(i + 1, [...acc, items[i]])
  }
  rec(0, [])
  return out
}

/**
 * Combinaciones útiles: todas las cabañas del mismo sitio y ninguna sobra
 * (si quitas cualquiera, ya no caben).
 */
export function usefulCombos<T extends SplitProperty & { site_group: string | null }>(cabins: T[], guests: GuestCounts): T[][] {
  const bySite = new Map<string, T[]>()
  for (const c of cabins) {
    const g = c.site_group?.trim()
    if (!g) continue
    if (!bySite.has(g)) bySite.set(g, [])
    bySite.get(g)!.push(c)
  }
  const need = guests.adults + guests.children
  const out: T[][] = []
  for (const list of bySite.values()) {
    for (const combo of combinations(list)) {
      const cap = combo.reduce((s, c) => s + c.capacity, 0)
      if (cap < need) continue
      if (combo.some((c) => cap - c.capacity >= need)) continue
      if (splitGuests(combo, guests)) out.push(combo)
    }
  }
  return out
}
