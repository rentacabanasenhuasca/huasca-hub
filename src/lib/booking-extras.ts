// Extras agregados a una reserva ya hecha (ver booking_extra_requests): el
// socio o su personal los elige y el huésped los paga con un link. Este
// archivo NO es 'use server': solo lo usan acciones y páginas del servidor.
import { createServiceClient } from '@/lib/supabase/service'

export type ExtraItem = {
  addon_id: string
  name: string
  quantity: number
  unit_price_mxn: number // lo que paga el huésped (con el margen)
  partner_unit_price_mxn: number // lo que recibe el socio, completo
  subtotal_mxn: number
}

export type EligibleAddon = {
  id: string
  name: string
  description: string | null
  unit: 'flat' | 'per_unit'
  min_quantity: number
  max_quantity: number
  guest_price: number
  partner_price: number
  photo_url: string | null
}

/** Extras del socio, aprobados y activos, que aplican a esa cabaña. */
export async function eligiblePartnerAddons(partnerId: string, propertyId: string): Promise<EligibleAddon[]> {
  const service = createServiceClient()
  const { data } = await service
    .from('addons')
    .select('id, name, description, unit, min_quantity, max_quantity, price_mxn, partner_price_mxn, photo_url, review_state, addon_properties(property_id)')
    .eq('partner_id', partnerId)
    .eq('active', true)
    .order('sort_order')
  return (data ?? [])
    .filter((a) => a.review_state !== 'en_revision' && a.partner_price_mxn != null)
    .filter((a) => {
      const props = ((a.addon_properties as { property_id: string }[] | null) ?? []).map((r) => r.property_id)
      return props.length === 0 || props.includes(propertyId)
    })
    .map((a) => ({
      id: a.id as string,
      name: a.name as string,
      description: (a.description as string | null) ?? null,
      unit: (a.unit as 'flat' | 'per_unit') ?? 'per_unit',
      min_quantity: Math.max(1, Number(a.min_quantity ?? 1)),
      max_quantity: Math.max(1, Number(a.max_quantity ?? 10)),
      guest_price: Number(a.price_mxn),
      partner_price: Number(a.partner_price_mxn),
      photo_url: (a.photo_url as string | null) ?? null,
    }))
}

export function extrasLink(siteUrl: string, token: string, lang?: string | null) {
  return `${siteUrl}${lang === 'en' ? '/en' : ''}/pagar-extras/${token}`
}

/**
 * Extras que el huésped puede agregar a una reserva ya hecha desde "Mi
 * reserva": en cabañas de socio, solo los de ese socio; en las propias, solo
 * los de Huasca Retreats. Se omiten los que piden respuestas obligatorias
 * (ej. el texto de un letrero), porque eso se pide en el checkout.
 */
export async function eligibleAddonsForBooking(property: { id: string; host_id: string; partner_id: string | null }): Promise<EligibleAddon[]> {
  const service = createServiceClient()
  const { data } = await service
    .from('addons')
    .select('id, name, description, unit, min_quantity, max_quantity, price_mxn, partner_id, partner_price_mxn, photo_url, review_state, questions, addon_properties(property_id)')
    .eq('host_id', property.host_id)
    .eq('active', true)
    .order('sort_order')
  return (data ?? [])
    .filter((a) => ((a.partner_id as string | null) ?? null) === (property.partner_id ?? null))
    .filter((a) => a.review_state !== 'en_revision')
    .filter((a) => !((a.questions as { required?: boolean }[] | null) ?? []).some((q) => q.required))
    .filter((a) => {
      const props = ((a.addon_properties as { property_id: string }[] | null) ?? []).map((r) => r.property_id)
      return props.length === 0 || props.includes(property.id)
    })
    .map((a) => ({
      id: a.id as string,
      name: a.name as string,
      description: (a.description as string | null) ?? null,
      unit: (a.unit as 'flat' | 'per_unit') ?? 'per_unit',
      min_quantity: Math.max(1, Number(a.min_quantity ?? 1)),
      max_quantity: Math.max(1, Number(a.max_quantity ?? 10)),
      guest_price: Number(a.price_mxn),
      partner_price: a.partner_id ? Number(a.partner_price_mxn ?? 0) : 0,
      photo_url: (a.photo_url as string | null) ?? null,
    }))
}
