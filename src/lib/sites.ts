// "Sitios": grupos de cabañas que están en el mismo lugar (campo site_group
// de cada propiedad, se define en el admin). Sirve para avisarle al huésped
// en qué lugar está la cabaña y que otras cabañas pueden estar en otro lado,
// porque pasaba que alguien rentaba dos cabañas pensando que estaban juntas.
import type { SupabaseClient } from '@supabase/supabase-js'

export type SitePoint = { site: string; lat: number; lng: number }

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** "a 450 m" / "a 4.6 km" (en: "450 m away" / "4.6 km away"). */
export function formatDistance(km: number, en = false) {
  const txt = km < 1 ? `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m` : `${km.toFixed(1)} km`
  return en ? `${txt} away` : `a ${txt}`
}

/** Centro de cada sitio (promedio de sus cabañas publicadas con ubicación). */
export function siteCentroids(rows: { site_group: string | null; lat: number | string | null; lng: number | string | null }[]) {
  const acc = new Map<string, { lat: number; lng: number; n: number }>()
  for (const r of rows) {
    const site = (r.site_group ?? '').trim()
    if (!site || r.lat == null || r.lng == null) continue
    const cur = acc.get(site) ?? { lat: 0, lng: 0, n: 0 }
    cur.lat += Number(r.lat)
    cur.lng += Number(r.lng)
    cur.n += 1
    acc.set(site, cur)
  }
  return [...acc.entries()].map(([site, v]) => ({ site, lat: v.lat / v.n, lng: v.lng / v.n })) as SitePoint[]
}

export async function loadSitePoints(supabase: SupabaseClient) {
  const { data } = await supabase
    .from('properties')
    .select('site_group, lat, lng')
    .eq('status', 'published')
    .not('site_group', 'is', null)
  return siteCentroids(data ?? [])
}

/** Los otros sitios con su distancia a este, del más cercano al más lejano. */
export function otherSites(site: string | null | undefined, points: SitePoint[]) {
  const me = points.find((p) => p.site === site)
  if (!me) return [] as { site: string; km: number }[]
  return points
    .filter((p) => p.site !== me.site)
    .map((p) => ({ site: p.site, km: distanceKm(me, p) }))
    .sort((a, b) => a.km - b.km)
}

export type SiteConflict = {
  bookingId: string
  propertyName: string
  site: string | null
  checkIn: string
  checkOut: string
  km: number | null
}

/**
 * Otras reservas confirmadas del mismo huésped (mismo correo o teléfono) que
 * se cruzan con estas fechas y están en OTRO sitio. Se usa para avisar antes
 * de pagar y en los correos de confirmación.
 */
export async function findSiteConflicts(
  supabase: SupabaseClient,
  opts: {
    email?: string | null
    phone?: string | null
    checkIn: string
    checkOut: string
    site: string | null
    excludeBookingId?: string
    excludeGroupId?: string | null
  }
): Promise<SiteConflict[]> {
  const email = (opts.email ?? '').trim().toLowerCase()
  const digits = (opts.phone ?? '').replace(/\D/g, '').slice(-10)
  if (!email && digits.length < 10) return []

  const { data } = await supabase
    .from('bookings')
    .select('id, guest_email, guest_phone, check_in, check_out, group_booking_id, properties ( name, site_group, lat, lng )')
    .eq('status', 'confirmed')
    .lt('check_in', opts.checkOut)
    .gt('check_out', opts.checkIn)
    .limit(200)

  const points = await loadSitePoints(supabase)
  const me = points.find((p) => p.site === opts.site) ?? null

  const out: SiteConflict[] = []
  for (const b of data ?? []) {
    if (opts.excludeBookingId && b.id === opts.excludeBookingId) continue
    if (opts.excludeGroupId && b.group_booking_id === opts.excludeGroupId) continue
    const sameEmail = email && String(b.guest_email ?? '').trim().toLowerCase() === email
    const samePhone = digits.length === 10 && String(b.guest_phone ?? '').replace(/\D/g, '').slice(-10) === digits
    if (!sameEmail && !samePhone) continue
    const p = (Array.isArray(b.properties) ? b.properties[0] : b.properties) as
      | { name: string; site_group: string | null; lat: number | null; lng: number | null }
      | null
    if (!p) continue
    const otherSite = p.site_group?.trim() || null
    // Mismo sitio: están juntas, no hay nada que avisar.
    if (opts.site && otherSite && otherSite === opts.site) continue
    const other = points.find((x) => x.site === otherSite) ?? (p.lat != null && p.lng != null ? { lat: Number(p.lat), lng: Number(p.lng) } : null)
    out.push({
      bookingId: b.id,
      propertyName: p.name,
      site: otherSite,
      checkIn: b.check_in,
      checkOut: b.check_out,
      km: me && other ? distanceKm(me, other) : null,
    })
  }
  return out
}
