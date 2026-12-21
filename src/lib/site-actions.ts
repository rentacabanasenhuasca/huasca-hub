'use server'

import { createServiceClient } from '@/lib/supabase/service'
import { findSiteConflicts } from '@/lib/sites'

export type SiteConflictInfo = {
  thisSite: string | null
  conflicts: { propertyName: string; site: string | null; checkIn: string; checkOut: string; km: number | null }[]
}

/**
 * Antes de pagar: ¿este huésped ya tiene otra cabaña reservada en esas fechas
 * que está en otro lugar? Para no revelar reservas de otras personas, solo
 * cuenta si coinciden correo Y teléfono con la otra reserva.
 */
export async function checkSiteConflictsAction(input: {
  propertyId: string
  checkin: string
  checkout: string
  email: string
  phone: string
}): Promise<SiteConflictInfo> {
  const email = (input.email ?? '').trim().toLowerCase()
  const digits = (input.phone ?? '').replace(/\D/g, '').slice(-10)
  if (!/^\S+@\S+\.\S+$/.test(email) || digits.length < 10) return { thisSite: null, conflicts: [] }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.checkin) || !/^\d{4}-\d{2}-\d{2}$/.test(input.checkout)) return { thisSite: null, conflicts: [] }

  const supabase = createServiceClient()
  const { data: prop } = await supabase.from('properties').select('site_group').eq('id', input.propertyId).maybeSingle()
  const thisSite = ((prop?.site_group as string | null) ?? '').trim() || null

  const byEmail = await findSiteConflicts(supabase, { email, checkIn: input.checkin, checkOut: input.checkout, site: thisSite })
  const byPhone = await findSiteConflicts(supabase, { phone: digits, checkIn: input.checkin, checkOut: input.checkout, site: thisSite })
  const phoneIds = new Set(byPhone.map((c) => c.bookingId))
  const conflicts = byEmail
    .filter((c) => phoneIds.has(c.bookingId))
    .map(({ propertyName, site, checkIn, checkOut, km }) => ({ propertyName, site, checkIn, checkOut, km }))
  return { thisSite, conflicts }
}
