'use server'

import { normalizeTime, DEFAULT_CHECK_IN, DEFAULT_CHECK_OUT } from '@/lib/stay-times'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireHost } from '@/lib/hosts'
import { generateUniqueSlug } from '@/lib/slug'
import { removeUnreferencedFiles } from '@/lib/storage-cleanup'
import { coordsFromMapsLink } from '@/lib/huasca-places'

type ActionState = { error: string | null }

const DAY_KEYS = ['0', '1', '2', '3', '4', '5', '6']

function parseDays(formData: FormData, field: string) {
  const selected = DAY_KEYS.filter((d) => formData.get(`${field}_${d}`) === 'on').map(Number)
  return selected.length > 0 ? selected : [0, 1, 2, 3, 4, 5, 6]
}

function num(formData: FormData, field: string): number | null {
  const raw = formData.get(field)
  if (raw === null || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

function parseMinNightsByDay(formData: FormData): Record<string, number> {
  const result: Record<string, number> = {}
  for (const d of DAY_KEYS) {
    const n = num(formData, `min_nights_day_${d}`)
    if (n !== null && n >= 1) result[d] = n
  }
  return result
}

// La ubicación del mapa sale de la liga de Google Maps. Si la liga no se
// puede leer, se usan la latitud y longitud escritas a mano (en Huasca la
// longitud siempre es negativa: si se escribió sin el signo, se corrige).
async function fillCoords(payload: { google_maps_link: string | null; lat: number | null; lng: number | null }) {
  const fromLink = await coordsFromMapsLink(payload.google_maps_link)
  if (fromLink) {
    payload.lat = fromLink.lat
    payload.lng = fromLink.lng
  } else if (payload.lng != null && payload.lng > 0 && payload.lat != null && payload.lat > 14 && payload.lat < 33) {
    payload.lng = -payload.lng
  }
}

function buildPropertyPayload(formData: FormData) {
  return {
    name: String(formData.get('name') || '').trim(),
    description: String(formData.get('description') || '').trim() || null,
    description_en: String(formData.get('description_en') || '').trim() || null,

    capacity: num(formData, 'capacity') ?? 1,
    bedrooms: num(formData, 'bedrooms') ?? 1,
    beds: num(formData, 'beds') ?? 1,
    bathrooms: num(formData, 'bathrooms') ?? 1,

    infants_count_toward_capacity: formData.get('infants_count_toward_capacity') === 'on',
    max_infants: num(formData, 'max_infants'),
    max_children: num(formData, 'max_children'),

    weekday_price_mxn: num(formData, 'weekday_price_mxn') ?? 0,
    weekend_price_mxn: num(formData, 'weekend_price_mxn') ?? 0,
    price_tier: (String(formData.get('price_tier') || '') || null) as
      | 'accesible'
      | 'media'
      | 'lujo'
      | null,
    admin_rating: (() => {
      const r = Number(formData.get('admin_rating'))
      return formData.get('admin_rating') && Number.isFinite(r) ? Math.min(5, Math.max(1, Math.round(r * 10) / 10)) : null
    })(),
    base_occupancy: num(formData, 'base_occupancy') ?? num(formData, 'capacity') ?? 1,
    extra_guest_fee_mxn: num(formData, 'extra_guest_fee_mxn') ?? 0,
    pet_fee_mxn: Math.max(0, num(formData, 'pet_fee_mxn') ?? 0),

    google_maps_link: String(formData.get('google_maps_link') || '').trim() || null,
    arrival_instructions: String(formData.get('arrival_instructions') || '').trim().slice(0, 3000) || null,
    check_in_time: normalizeTime(formData.get('check_in_time')) ?? DEFAULT_CHECK_IN,
    site_group: String(formData.get('site_group') || '').trim().slice(0, 60) || null,
    check_out_time: normalizeTime(formData.get('check_out_time')) ?? DEFAULT_CHECK_OUT,
    lat: num(formData, 'lat'),
    lng: num(formData, 'lng'),
    show_exact_location: formData.get('show_exact_location') === 'on',

    pet_friendly: formData.get('pet_friendly') === 'on',
    status: (formData.get('status') === 'published' ? 'published' : 'draft') as
      | 'draft'
      | 'published',
    booking_mode: (formData.get('booking_mode') === 'whatsapp' ? 'whatsapp' : 'online') as 'online' | 'whatsapp',
    for_sale: formData.get('for_sale') === 'on',

    min_nights: num(formData, 'min_nights') ?? 1,
    min_nights_by_day: parseMinNightsByDay(formData),
    max_nights: num(formData, 'max_nights'),
    min_advance_days: num(formData, 'min_advance_days') ?? 0,
    booking_window_days: num(formData, 'booking_window_days') ?? 365,
    allowed_arrival_days: parseDays(formData, 'arrival'),
    allowed_departure_days: parseDays(formData, 'departure'),
    cancellation_policy: (String(formData.get('cancellation_policy') || 'moderada') ||
      'moderada') as 'flexible' | 'moderada' | 'estricta',
  }
}

async function syncAmenities(
  supabase: Awaited<ReturnType<typeof createClient>>,
  propertyId: string,
  formData: FormData
) {
  const amenityIds = formData.getAll('amenity_ids').map(String)

  await supabase.from('property_amenities').delete().eq('property_id', propertyId)

  if (amenityIds.length > 0) {
    const rows = amenityIds.map((amenityId) => ({
      property_id: propertyId,
      amenity_id: amenityId,
      description: String(formData.get(`amenity_note_${amenityId}`) || '').trim() || null,
    }))
    const { error } = await supabase.from('property_amenities').insert(rows)
    if (error) throw new Error(`No se pudieron guardar las amenidades: ${error.message}`)
  }
}

async function syncPhotos(
  supabase: Awaited<ReturnType<typeof createClient>>,
  propertyId: string,
  formData: FormData
) {
  const urls = formData.getAll('photo_url').map(String)
  const categories = formData.getAll('photo_category').map(String)
  const descriptions = formData.getAll('photo_description').map(String)

  const { data: previous } = await supabase.from('property_photos').select('url').eq('property_id', propertyId)
  await supabase.from('property_photos').delete().eq('property_id', propertyId)

  const rows = urls
    .map((url, i) => ({
      property_id: propertyId,
      url: url.trim(),
      category: categories[i]?.trim() || null,
      description: descriptions[i]?.trim() || null,
      sort_order: i,
    }))
    .filter((r) => r.url.length > 0)

  if (rows.length > 0) {
    const { error } = await supabase.from('property_photos').insert(rows)
    if (error) throw new Error(`No se pudieron guardar las fotos: ${error.message}`)
  }

  // Fotos que se quitaron en el formulario: borrar el archivo de Storage si
  // ya ninguna otra propiedad lo usa.
  const kept = new Set(rows.map((r) => r.url))
  await removeUnreferencedFiles((previous ?? []).map((r) => r.url).filter((u) => !kept.has(u)))
}

async function syncBeds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  propertyId: string,
  formData: FormData
) {
  const roomTypes = formData.getAll('bed_room_type').map(String)
  const bedTypes = formData.getAll('bed_type').map(String)
  const quantities = formData.getAll('bed_quantity').map(String)
  const roomNumbers = formData.getAll('bed_room_number').map(String)

  await supabase.from('property_beds').delete().eq('property_id', propertyId)

  const rows = bedTypes
    .map((bedType, i) => ({
      property_id: propertyId,
      room_type: roomTypes[i] === 'altillo_tapanco' || roomTypes[i] === 'otro' ? roomTypes[i] : 'recamara',
      room_number:
        roomTypes[i] === 'altillo_tapanco' || roomTypes[i] === 'otro' ? null : Math.max(1, Number(roomNumbers[i]) || 1),
      bed_type: bedType,
      quantity: Math.max(1, Number(quantities[i]) || 1),
      sort_order: i,
    }))
    .filter((r) => r.bed_type)

  if (rows.length > 0) {
    const { error } = await supabase.from('property_beds').insert(rows)
    if (error) throw new Error(`No se pudieron guardar las camas: ${error.message}`)
  }
}

export async function createProperty(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const host = await requireHost()
  const supabase = await createClient()

  const payload = buildPropertyPayload(formData)
  await fillCoords(payload)
  if (!payload.name) return { error: 'El nombre de la propiedad es obligatorio.' }
  if (payload.weekday_price_mxn <= 0 || payload.weekend_price_mxn <= 0) {
    return { error: 'Define un precio entre semana y fin de semana mayor a 0.' }
  }

  const slug = await generateUniqueSlug(supabase, payload.name)

  const { data: property, error } = await supabase
    .from('properties')
    .insert({ ...payload, host_id: host.id, slug })
    .select('id')
    .single()

  if (error || !property) {
    return { error: `No se pudo crear la propiedad: ${error?.message}` }
  }

  try {
    await syncAmenities(supabase, property.id, formData)
    await syncPhotos(supabase, property.id, formData)
    await syncBeds(supabase, property.id, formData)
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Error guardando detalles.' }
  }

  revalidatePath('/admin/propiedades')
  redirect(`/admin/propiedades/${property.id}?creada=1`)
}

export async function updateProperty(
  propertyId: string,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const host = await requireHost()
  const supabase = await createClient()

  const payload = buildPropertyPayload(formData)
  await fillCoords(payload)
  if (!payload.name) return { error: 'El nombre de la propiedad es obligatorio.' }

  // Mientras la propiedad siga en borrador (todavía no es pública), su URL se
  // regenera a partir del nombre al renombrarla. Así una cabaña creada con
  // "Duplicar" ("Glasshouse Natural (copia)") y luego renombrada a
  // "Glasshouse Galería" queda en /cabanas/glasshouse-galeria y no en
  // /cabanas/glasshouse-natural-copia-copia-copia. Ya publicada, la URL no
  // se toca para no romper ligas compartidas ni lo indexado por Google.
  const { data: current } = await supabase
    .from('properties')
    .select('name, status')
    .eq('id', propertyId)
    .eq('host_id', host.id)
    .maybeSingle()
  const slugUpdate =
    current && current.status === 'draft' && current.name !== payload.name
      ? { slug: await generateUniqueSlug(supabase, payload.name, propertyId) }
      : {}

  const { error } = await supabase
    .from('properties')
    .update({ ...payload, ...slugUpdate, updated_at: new Date().toISOString() })
    .eq('id', propertyId)
    .eq('host_id', host.id)

  if (error) {
    return { error: `No se pudo guardar: ${error.message}` }
  }

  try {
    await syncAmenities(supabase, propertyId, formData)
    await syncPhotos(supabase, propertyId, formData)
    await syncBeds(supabase, propertyId, formData)
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Error guardando detalles.' }
  }

  revalidatePath('/admin/propiedades')
  revalidatePath(`/admin/propiedades/${propertyId}`)
  return { error: null }
}

export async function deleteProperty(propertyId: string) {
  const host = await requireHost()
  const supabase = await createClient()

  // "Eliminar" archiva la propiedad en vez de borrarla: desaparece del admin,
  // del calendario y del sitio, pero se conserva su historial de reservas,
  // sus fotos y los datos de revenue que apuntan a ella. (Un borrado real
  // fallaba en silencio por esas referencias y además se llevaba el historial.)
  const today = new Date().toISOString().slice(0, 10)
  const { count: upcoming } = await supabase
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .eq('property_id', propertyId)
    .eq('status', 'confirmed')
    .gte('check_out', today)
  if ((upcoming ?? 0) > 0) {
    redirect(`/admin/propiedades/${propertyId}?error=reservas`)
  }

  const { error } = await supabase
    .from('properties')
    .update({ archived_at: new Date().toISOString(), status: 'draft' })
    .eq('id', propertyId)
    .eq('host_id', host.id)
  if (error) redirect(`/admin/propiedades/${propertyId}?error=archivar`)

  // Los colaboradores ya no deben verla en su panel.
  await supabase.from('staff_property_access').delete().eq('property_id', propertyId)

  revalidatePath('/admin/propiedades')
  revalidatePath('/')
  redirect('/admin/propiedades')
}

// Crea una copia completa de una propiedad (datos, amenidades, fotos y
// camas) como borrador, para no tener que llenar todo de cero cuando una
// cabaña es muy parecida a otra que ya existe. No copia los calendarios
// iCal conectados ni las plantillas de correo — esas son específicas de
// cada propiedad y el anfitrión las configura de nuevo si las necesita.
export async function duplicateProperty(propertyId: string) {
  const host = await requireHost()
  const supabase = await createClient()

  const { data: property } = await supabase
    .from('properties')
    .select('*')
    .eq('id', propertyId)
    .eq('host_id', host.id)
    .maybeSingle()
  if (!property) return { error: 'Propiedad no encontrada.' }

  const { id: _id, slug: _slug, created_at: _createdAt, updated_at: _updatedAt, ...rest } =
    property as Record<string, unknown>
  const newName = `${property.name} (copia)`
  const slug = await generateUniqueSlug(supabase, newName)

  const { data: newProperty, error } = await supabase
    .from('properties')
    .insert({ ...rest, name: newName, slug, status: 'draft' })
    .select('id')
    .single()

  if (error || !newProperty) {
    return { error: `No se pudo duplicar la propiedad: ${error?.message}` }
  }

  try {
    const [{ data: amenities }, { data: photos }, { data: beds }] = await Promise.all([
      supabase.from('property_amenities').select('amenity_id, description').eq('property_id', propertyId),
      supabase
        .from('property_photos')
        .select('url, category, description, sort_order')
        .eq('property_id', propertyId),
      supabase
        .from('property_beds')
        .select('room_type, room_number, bed_type, quantity, sort_order')
        .eq('property_id', propertyId),
    ])

    if (amenities && amenities.length > 0) {
      await supabase.from('property_amenities').insert(
        amenities.map((a) => ({ property_id: newProperty.id, amenity_id: a.amenity_id, description: a.description }))
      )
    }
    if (photos && photos.length > 0) {
      await supabase.from('property_photos').insert(
        photos.map((p) => ({
          property_id: newProperty.id,
          url: p.url,
          category: p.category,
          description: p.description,
          sort_order: p.sort_order,
        }))
      )
    }
    if (beds && beds.length > 0) {
      await supabase.from('property_beds').insert(
        beds.map((b) => ({
          property_id: newProperty.id,
          room_type: b.room_type,
          room_number: b.room_number,
          bed_type: b.bed_type,
          quantity: b.quantity,
          sort_order: b.sort_order,
        }))
      )
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Error copiando los detalles de la propiedad.' }
  }

  revalidatePath('/admin/propiedades')
  redirect(`/admin/propiedades/${newProperty.id}?duplicada=1`)
}
