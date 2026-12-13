import { createServiceClient } from '@/lib/supabase/service'
import type { PartnerPropertyValues } from './PartnerPropertyForm'

export async function loadAmenities() {
  const service = createServiceClient()
  const { data } = await service.from('amenities').select('id, category, label, sort_order').order('category').order('sort_order')
  return (data ?? []).map((a) => ({ id: a.id as string, category: a.category as string, label: a.label as string }))
}

// La descripción pública se guarda como "texto\n\nUbicación: …\n\nServicios: …";
// aquí se separa otra vez para el formulario.
export function splitDescription(full: string | null) {
  let description = full ?? ''
  let location = ''
  let services = ''
  const s = description.match(/\n\nServicios: ([\s\S]*)$/)
  if (s) {
    services = s[1].trim()
    description = description.slice(0, s.index)
  }
  const l = description.match(/\n\nUbicación: ([\s\S]*)$/)
  if (l) {
    location = l[1].trim()
    description = description.slice(0, l.index)
  }
  return { description: description.trim(), location, services }
}

export const EMPTY_VALUES: PartnerPropertyValues = {
  name: '',
  description: '',
  location_text: '',
  services_text: '',
  google_maps_link: '',
  arrival_instructions: '',
  check_in_time: '15:00',
  check_out_time: '10:00',
  capacity: 2,
  bedrooms: 1,
  beds: 1,
  bathrooms: 1,
  pet_friendly: false,
  min_nights: 1,
  partner_price_weekday: '',
  partner_price_weekend: '',
  base_guests: 2,
  extra_guest_fee: '',
  pet_fee: '',
  amenity_ids: [],
  photos: [],
  bed_rows: [],
}

// Fotos que el socio ya subió pero que no están en ninguna cabaña (por
// ejemplo, si no terminó de registrarla). Se le vuelven a mostrar en
// "Registrar mi cabaña" para que no tenga que subirlas otra vez.
export async function loadPendingPartnerPhotos(partnerId: string, userId: string) {
  const service = createServiceClient()
  const folder = `partners/${userId}`
  const [{ data: files }, { data: props }] = await Promise.all([
    service.storage.from('property-photos').list(folder, { limit: 200, sortBy: { column: 'created_at', order: 'asc' } }),
    service.from('properties').select('id, created_at').eq('partner_id', partnerId),
  ])
  const ids = (props ?? []).map((p) => p.id as string)
  const lastCreatedAt = Math.max(0, ...(props ?? []).map((p) => new Date(p.created_at as string).getTime() || 0))
  const used = new Set<string>()
  if (ids.length > 0) {
    const { data: rows } = await service.from('property_photos').select('url').in('property_id', ids)
    for (const r of rows ?? []) used.add(r.url as string)
  }
  const photos = (files ?? [])
    .filter((f) => f.id && new Date(f.created_at || 0).getTime() > lastCreatedAt && /\.(jpe?g|png|webp|heic|heif|gif|avif)$/i.test(f.name))
    .map((f) => service.storage.from('property-photos').getPublicUrl(`${folder}/${f.name}`).data.publicUrl)
    .filter((url) => !used.has(url))
  return { photos, lastCreatedAt }
}
