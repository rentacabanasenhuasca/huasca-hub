'use server'

// Acciones del panel de socios (/socios). Todo pasa por el servidor con la
// service key, revisando siempre que la cabaña sea del socio que la toca.
import { normalizeTime, DEFAULT_CHECK_IN, DEFAULT_CHECK_OUT } from '@/lib/stay-times'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import {
  PARTNER_FEE_PCT,
  PARTNER_MARKUP_PCT,
  adminEmail,
  escapeHtml,
  findPartnerByUserId,
  guestPrice,
  notifyAdmin,
  partnerProperty,
  requirePartner,
  requirePartnerAccess,
  canSeeProperty,
  validateClabe,
} from '@/lib/partners'
import { generateUniqueSlug } from '@/lib/slug'
import { recomputeCalendarRange } from '@/lib/calendar'
import { todayInMexicoStr } from '@/lib/dates'
import { guessPlatform } from '@/lib/ical'
import { syncOneIcalSource } from '@/lib/ical-sync'
import { cleanGuest, createStay, type GuestInput } from '@/lib/manual-stays'
import { loadStay, moveStay, updateStayPayment } from '@/lib/manual-stays-ops'
import { SITE_URL } from '@/lib/site'
import { coordsFromMapsLink } from '@/lib/huasca-places'

type Result = { error: string | null }
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function num(formData: FormData, field: string): number | null {
  const raw = formData.get(field)
  if (raw === null || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

// ---- Registro --------------------------------------------------------------
export async function registerPartner(_prev: Result, formData: FormData): Promise<Result> {
  const name = String(formData.get('name') || '').trim()
  const email = String(formData.get('email') || '').trim().toLowerCase()
  const phone = String(formData.get('phone') || '').trim()
  const password = String(formData.get('password') || '')
  const terms = formData.get('terms') === 'on'

  if (!name || !email || !phone) return { error: 'Llena tu nombre, correo y teléfono.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Ese correo no parece válido.' }
  if (password.length < 8) return { error: 'La contraseña debe tener al menos 8 caracteres.' }
  if (!terms) return { error: 'Para registrarte necesitas aceptar los términos para socios.' }

  const service = createServiceClient()
  const { data: created, error: authError } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name, role: 'partner' },
  })
  if (authError || !created.user) {
    const msg = authError?.message ?? ''
    if (/already|registered|exists/i.test(msg)) {
      return { error: 'Ya existe una cuenta con ese correo. Entra con tu contraseña en huascaretreats.com/login.' }
    }
    return { error: `No se pudo crear tu cuenta: ${msg}` }
  }

  const { error: insertError } = await service.from('partners').insert({
    user_id: created.user.id,
    name,
    email,
    phone,
    terms_accepted_at: new Date().toISOString(),
  })
  if (insertError) {
    await service.auth.admin.deleteUser(created.user.id)
    return { error: `No se pudo crear tu cuenta: ${insertError.message}` }
  }

  const supabase = await createClient()
  await supabase.auth.signInWithPassword({ email, password })

  // Sin correo al registrarse: el único aviso al administrador llega cuando
  // el socio termina de subir su cabaña (ver savePartnerProperty).

  redirect('/socios?bienvenido=1')
}

// ---- Datos de pago -----------------------------------------------------------
export async function savePartnerBank(_prev: Result, formData: FormData): Promise<Result> {
  const partner = await requirePartner()
  const holder = String(formData.get('bank_holder') || '').trim()
  const rfc = String(formData.get('bank_rfc') || '').trim().toUpperCase()
  const proofPath = String(formData.get('bank_proof_path') || '').trim()
  const check = validateClabe(String(formData.get('bank_clabe') || ''))

  if (!holder) return { error: 'Escribe el nombre del titular de la cuenta, tal como aparece en tu estado de cuenta.' }
  if (!check.ok) return { error: check.error }
  if (rfc && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(rfc)) return { error: 'Ese RFC no tiene el formato correcto (puedes dejarlo vacío).' }
  if (!proofPath) return { error: 'Sube la carátula de tu estado de cuenta para poder verificar la cuenta.' }
  if (!proofPath.startsWith(`${partner.user_id}/`)) return { error: 'Archivo no válido. Vuelve a subirlo.' }

  const changed = check.clabe !== partner.bank_clabe || holder !== partner.bank_holder || proofPath !== partner.bank_proof_path
  const service = createServiceClient()
  const { error } = await service
    .from('partners')
    .update({
      bank_holder: holder,
      bank_name: check.bank,
      bank_clabe: check.clabe,
      bank_rfc: rfc || null,
      bank_proof_path: proofPath,
      bank_updated_at: new Date().toISOString(),
      ...(changed ? { bank_verified_at: null } : {}),
    })
    .eq('id', partner.id)
  if (error) return { error: `No se pudieron guardar tus datos: ${error.message}` }

  // Sin paso de verificación ni correo: los datos quedan registrados y se
  // ven en Admin → Socios cuando toque pagarle.

  revalidatePath('/socios')
  return { error: null }
}

// ---- Cabaña ------------------------------------------------------------------
export async function savePartnerProperty(propertyId: string | null, _prev: Result, formData: FormData): Promise<Result> {
  const access = await requirePartnerAccess('can_edit_property')
  const { partner } = access
  // El personal del socio solo edita cabañas que ya existen y que tiene asignadas.
  if (access.staff && (!propertyId || !canSeeProperty(access, propertyId))) return { error: 'No tienes permiso para esta cabaña.' }
  const service = createServiceClient()

  const name = String(formData.get('name') || '').trim()
  const description = String(formData.get('description') || '').trim()
  const services = String(formData.get('services_text') || '').trim()
  const location = String(formData.get('location_text') || '').trim()
  const mapsLink = String(formData.get('google_maps_link') || '').trim()
  const arrival = String(formData.get('arrival_instructions') || '').trim().slice(0, 3000)
  const checkInTime = normalizeTime(formData.get('check_in_time')) ?? DEFAULT_CHECK_IN
  const checkOutTime = normalizeTime(formData.get('check_out_time')) ?? DEFAULT_CHECK_OUT
  const weekday = num(formData, 'partner_price_weekday')
  const weekend = num(formData, 'partner_price_weekend')
  const minNights = Math.max(1, Math.min(30, num(formData, 'min_nights') ?? 1))
  const capacity = Math.max(1, num(formData, 'capacity') ?? 2)
  // Precio base para N personas; más personas pagan el extra por noche.
  const baseGuests = Math.max(1, Math.min(capacity, num(formData, 'base_guests') ?? capacity))
  const extraFee = Math.max(0, Math.round(num(formData, 'extra_guest_fee') ?? 0))
  const petsAllowed = formData.get('pet_friendly') === 'on'
  const petFee = petsAllowed ? Math.max(0, Math.round(num(formData, 'pet_fee') ?? 0)) : 0
  const bedrooms = Math.max(0, num(formData, 'bedrooms') ?? 1)
  const beds = Math.max(0, num(formData, 'beds') ?? 1)
  const bathrooms = Math.max(0, num(formData, 'bathrooms') ?? 1)
  const amenityIds = formData.getAll('amenity_ids').map(String)
  const photoUrls = formData
    .getAll('photo_url')
    .map(String)
    .map((u) => u.trim())
    .filter(Boolean)

  if (!name) return { error: 'Ponle nombre a tu cabaña.' }
  if (description.length < 40) return { error: 'Escribe una descripción de al menos un par de renglones.' }
  if (!location) return { error: 'Escribe la ubicación (zona, comunidad o dirección aproximada).' }
  if (!/^https:\/\/(www\.)?(maps\.app\.goo\.gl|goo\.gl\/maps|google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)/i.test(mapsLink)) {
    return { error: 'Pega la liga de Google Maps de tu cabaña (en Maps: Compartir → Copiar vínculo).' }
  }
  if (arrival.length < 80) {
    return { error: 'Explica cómo llegar con más detalle (ruta, referencias, cómo es el camino y cómo reconocer la entrada).' }
  }
  if (!weekday || weekday < 300 || !weekend || weekend < 300) return { error: 'Pon tu precio por noche entre semana y en fin de semana.' }
  if (photoUrls.length < 3) return { error: 'Sube al menos 3 fotos de tu cabaña.' }
  const allowedPrefix = `/property-photos/partners/${partner.user_id}/`
  const ownPhotos = photoUrls.filter((u) => u.includes(allowedPrefix))

  // La descripción pública junta lo que escribió el socio, la ubicación y los
  // servicios extra, para que el huésped lo vea todo en la página.
  const fullDescription = [description, location ? `Ubicación: ${location}` : '', services ? `Servicios: ${services}` : '']
    .filter(Boolean)
    .join('\n\n')

  const payload = {
    name,
    description: fullDescription,
    capacity,
    base_occupancy: baseGuests,
    partner_extra_guest_fee: extraFee,
    extra_guest_fee_mxn: extraFee > 0 ? guestPrice(extraFee) : 0,
    partner_pet_fee: petFee,
    pet_fee_mxn: petFee > 0 ? guestPrice(petFee) : 0,
    bedrooms,
    beds,
    bathrooms,
    pet_friendly: formData.get('pet_friendly') === 'on',
    google_maps_link: mapsLink || null,
    ...(await coordsFromMapsLink(mapsLink)),
    arrival_instructions: arrival,
    check_in_time: checkInTime,
    check_out_time: checkOutTime,
    min_nights: minNights,
    partner_price_weekday: weekday,
    partner_price_weekend: weekend,
    weekday_price_mxn: guestPrice(weekday),
    weekend_price_mxn: guestPrice(weekend),
    updated_at: new Date().toISOString(),
  }

  let id = propertyId
  let isNew = false
  let wasInReview = false
  if (id) {
    const existing = await partnerProperty(partner.id, id)
    if (!existing) return { error: 'Esa cabaña no existe.' }
    wasInReview = existing.partner_state === 'review'
    if (existing.partner_state === 'removed') return { error: 'Esta cabaña fue quitada de la plataforma. Escríbenos para volver a activarla.' }
    // El precio al huésped respeta el margen que el anfitrión haya puesto a
    // esta cabaña (el socio no lo ve ni lo cambia).
    const markup = Number(existing.partner_markup_pct ?? PARTNER_MARKUP_PCT)
    payload.weekday_price_mxn = guestPrice(weekday, markup)
    payload.weekend_price_mxn = guestPrice(weekend, markup)
    payload.extra_guest_fee_mxn = extraFee > 0 ? guestPrice(extraFee, markup) : 0
    payload.pet_fee_mxn = petFee > 0 ? guestPrice(petFee, markup) : 0
    const { error } = await service.from('properties').update(payload).eq('id', id)
    if (error) return { error: `No se pudo guardar: ${error.message}` }
  } else {
    const admin = await adminEmail()
    if (!admin) return { error: 'La plataforma no está lista para recibir cabañas. Avísanos por WhatsApp.' }
    const slug = await generateUniqueSlug(service, name)
    const { data: created, error } = await service
      .from('properties')
      .insert({
        ...payload,
        host_id: admin.id,
        slug,
        status: 'draft',
        booking_mode: 'online',
        cancellation_policy: 'moderada',
        partner_id: partner.id,
        partner_state: 'review',
        partner_markup_pct: PARTNER_MARKUP_PCT,
        partner_fee_pct: PARTNER_FEE_PCT,
      })
      .select('id')
      .single()
    if (error || !created) return { error: `No se pudo registrar tu cabaña: ${error?.message}` }
    id = created.id as string
    isNew = true
    await seedPartnerEmailTemplates(id, partner.email)
  }

  // Amenidades y fotos (se reemplazan completas, como en el panel del anfitrión).
  // Cuartos y camas (mismo formato que el formulario del anfitrión).
  const bedTypes = formData.getAll('bed_type').map(String)
  const roomTypes = formData.getAll('bed_room_type').map(String)
  const roomNumbers = formData.getAll('bed_room_number').map(String)
  const quantities = formData.getAll('bed_quantity').map(String)
  const bedRows = bedTypes
    .map((bedType, i) => {
      const special = roomTypes[i] === 'altillo_tapanco' || roomTypes[i] === 'otro'
      return {
        property_id: id!,
        room_type: special ? roomTypes[i] : 'recamara',
        room_number: special ? null : Math.min(12, Math.max(1, Number(roomNumbers[i]) || 1)),
        bed_type: bedType.slice(0, 30),
        quantity: Math.min(20, Math.max(1, Number(quantities[i]) || 1)),
        sort_order: i,
      }
    })
    .filter((r) => ['individual', 'matrimonial', 'queen', 'king', 'litera', 'cuna', 'sofa_cama'].includes(r.bed_type))
    .slice(0, 40)
  const guestsLine =
    extraFee > 0
      ? `Precio para ${baseGuests} persona${baseGuests === 1 ? '' : 's'}; +$${extraFee} por persona extra por noche (huésped: +$${payload.extra_guest_fee_mxn}).`
      : `Mismo precio para cualquier número de personas (hasta ${capacity}).`
  const petsLine = !petsAllowed ? 'No acepta mascotas.' : petFee > 0 ? `Mascotas: $${petFee} por mascota por estancia (huésped: $${payload.pet_fee_mxn}).` : 'Acepta mascotas sin costo.'
  await service.from('property_beds').delete().eq('property_id', id!)
  if (bedRows.length > 0) await service.from('property_beds').insert(bedRows)

  await service.from('property_amenities').delete().eq('property_id', id)
  if (amenityIds.length > 0) {
    await service.from('property_amenities').insert(amenityIds.map((amenity_id) => ({ property_id: id, amenity_id })))
  }
  const { data: prevPhotos } = await service.from('property_photos').select('url').eq('property_id', id)
  const prevSet = new Set((prevPhotos ?? []).map((p) => p.url as string))
  // Solo se aceptan fotos que subió este socio o que ya tenía la cabaña.
  const finalPhotos = photoUrls.filter((u) => ownPhotos.includes(u) || prevSet.has(u))
  await service.from('property_photos').delete().eq('property_id', id)
  if (finalPhotos.length > 0) {
    await service
      .from('property_photos')
      .insert(finalPhotos.map((url, i) => ({ property_id: id, url, sort_order: i })))
  }

  const today = todayInMexicoStr()
  await recomputeCalendarRange(service, [id!], today, addDays(today, 400))

  if (isNew) {
    await notifyAdmin(`Cabaña nueva por revisar: ${name}`, [
      `<strong>${escapeHtml(partner.name)}</strong> registró la cabaña <strong>${escapeHtml(name)}</strong>.`,
      `Precio del socio: $${weekday} entre semana / $${weekend} fin de semana.<br />El huésped verá: $${payload.weekday_price_mxn} / $${payload.weekend_price_mxn} (puedes cambiar tu margen en Admin → Socios).<br />${guestsLine}<br />${petsLine}`,
      `<a href="${SITE_URL}/cabanas/${id}?vista=previa">Ver el anuncio tal como lo verá el huésped</a> (vista previa, todavía no está publicado).`,
      `Puedes cambiar fotos, textos o lo que necesites en <a href="${SITE_URL}/admin/propiedades/${id}">${SITE_URL}/admin/propiedades/${id}</a> y publicarla desde la misma vista previa o en <a href="${SITE_URL}/admin/socios">Admin → Socios</a>.`,
    ])
  } else if (!wasInReview) {
    // Si todavía está en revisión no avisamos cada cambio: la revisas cuando
    // te llegó el correo de "Cabaña nueva por revisar" y ves lo más reciente.
    await notifyAdmin(`Un socio editó su cabaña: ${name}`, [
      `<strong>${escapeHtml(partner.name)}</strong> guardó cambios en <strong>${escapeHtml(name)}</strong>.`,
      `Precio del socio: $${weekday} / $${weekend} (huésped: $${payload.weekday_price_mxn} / $${payload.weekend_price_mxn}). ${guestsLine} ${petsLine} Mínimo de noches: ${minNights}.`,
      `Puedes revisarla en <a href="${SITE_URL}/admin/propiedades/${id}">${SITE_URL}/admin/propiedades/${id}</a>.`,
    ])
  }

  revalidatePath('/socios')
  revalidatePath('/')
  if (isNew) redirect(`/socios/cabana/${id}?enviada=1`)
  return { error: null }
}

// Correos de reserva para la cabaña nueva: confirmación al huésped (igual que
// las cabañas propias) y aviso al administrador. El aviso al socio se manda
// aparte desde booking-emails.ts (con lo que le toca cobrar).
async function seedPartnerEmailTemplates(propertyId: string, _partnerEmail: string) {
  const service = createServiceClient()
  await service.from('email_templates').insert([
    {
      property_id: propertyId,
      name: 'Confirmación para el huésped',
      trigger_event: 'booking_created',
      recipient_type: 'guest',
      subject: 'Tu reserva en {{property_name}} está confirmada',
      body:
        'Hola {{guest_name}},\n\n' +
        '¡Tu reserva quedó confirmada! Aquí el resumen:\n\n' +
        'Cabaña: {{property_name}}\n' +
        'Llegada: {{check_in}}\n' +
        'Salida: {{check_out}}\n' +
        'Noches: {{nights}}\n' +
        'Huéspedes: {{adults}} adultos, {{children}} niños, {{infants}} infantes\n' +
        'Total pagado: {{total}}\n\n' +
        '{{addons}}\n\n' +
        'Cualquier duda, escríbenos a {{host_email}} o al {{host_phone}}.\n\n' +
        '¡Te esperamos en Huasca de Ocampo!',
      enabled: true,
    },
    {
      property_id: propertyId,
      name: 'Notificación para mí (administrador)',
      trigger_event: 'booking_created',
      recipient_type: 'admin',
      subject: 'Nueva reserva (socio): {{property_name}} ({{check_in}} — {{check_out}})',
      body:
        'Nueva reserva confirmada en una cabaña de socio.\n\n' +
        'Cabaña: {{property_name}}\n' +
        'Huésped: {{guest_name}} ({{guest_email}}, {{guest_phone}})\n' +
        'Llegada: {{check_in}}\n' +
        'Salida: {{check_out}}\n' +
        'Noches: {{nights}}\n' +
        'Huéspedes: {{adults}} adultos, {{children}} niños, {{infants}} infantes, mascotas: {{pets}}\n' +
        'Total cobrado: {{total}} · Pagado con: {{payment_provider}}\n' +
        'Notas del huésped: {{guest_notes}}\n\n' +
        '{{addons}}\n\n' +
        'ID de reserva: {{booking_id}}',
      enabled: true,
    },
  ])
}

export async function setPartnerPropertyState(propertyId: string, state: 'paused' | 'active' | 'removed'): Promise<Result> {
  const partner = await requirePartner()
  const property = await partnerProperty(partner.id, propertyId)
  if (!property) return { error: 'Esa cabaña no existe.' }
  const service = createServiceClient()

  if (state === 'removed') {
    const { count } = await service
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('property_id', propertyId)
      .eq('status', 'confirmed')
      .gte('check_out', todayInMexicoStr())
    if (count && count > 0) {
      return {
        error: `Tienes ${count} reserva(s) futura(s) en esta cabaña. Primero hay que atenderlas: escríbenos por WhatsApp y vemos juntos qué hacer. Mientras, puedes pausarla para que no entren más.`,
      }
    }
  }

  let update: Record<string, unknown>
  if (state === 'active') {
    if (!property.partner_approved_at) return { error: 'Tu cabaña todavía está en revisión. Te avisamos por correo cuando se publique.' }
    if (property.partner_state === 'removed') return { error: 'Esta cabaña fue quitada. Escríbenos para volver a activarla.' }
    update = { partner_state: 'active', status: 'published' }
  } else {
    update = { partner_state: state, status: 'draft' }
  }

  const { error } = await service.from('properties').update({ ...update, updated_at: new Date().toISOString() }).eq('id', propertyId)
  if (error) return { error: `No se pudo cambiar: ${error.message}` }

  const label = state === 'paused' ? 'pausó' : state === 'removed' ? 'quitó de la plataforma' : 'reactivó'
  await notifyAdmin(`Un socio ${label} su cabaña: ${property.name}`, [
    `<strong>${escapeHtml(partner.name)}</strong> ${label} <strong>${escapeHtml(property.name as string)}</strong>.`,
  ])

  revalidatePath('/socios')
  revalidatePath('/')
  return { error: null }
}

// ---- Calendario ----------------------------------------------------------------
export async function partnerSetBlock(
  propertyId: string,
  dates: string[],
  blocked: boolean,
  note?: string | null,
  guestInput?: GuestInput | null
): Promise<{ error: string | null }> {
  const partner = await requirePartner()
  const property = await partnerProperty(partner.id, propertyId)
  if (!property) return { error: 'Esa cabaña no es tuya.' }

  const clean = [...new Set(dates.filter((d) => DATE_RE.test(d)))]
  if (clean.length === 0) return { error: 'No hay fechas seleccionadas.' }
  if (clean.length > 400) return { error: 'Demasiadas fechas a la vez.' }
  const service = createServiceClient()
  const who = `${partner.name} (socio)`

  if (blocked) {
    const { data: existing } = await service
      .from('blocked_dates')
      .select('date, source')
      .eq('property_id', propertyId)
      .in('date', clean)
    const taken = new Set((existing ?? []).filter((r) => r.source !== 'manual').map((r) => r.date))
    const free = clean.filter((d) => !taken.has(d))
    if (free.length === 0) return { error: 'Esas fechas ya están ocupadas por una reserva o por otra plataforma.' }

    // Reserva por fuera: se guardan los datos del huésped (solo los ven el
    // socio, su equipo y el anfitrión).
    const guest = cleanGuest(guestInput)
    let stayId: string | null = null
    if (guest) {
      const stay = await createStay(service, {
        propertyId,
        dates: free,
        guest,
        createdBy: who,
        ownerKey: `partner:${partner.id}`,
        partnerId: partner.id,
      })
      if (stay.error) return { error: `No se pudieron guardar los datos del huésped: ${stay.error}` }
      stayId = stay.id
    }
    const rows = free.map((date) => ({
      property_id: propertyId,
      date,
      source: 'manual' as const,
      note: note?.trim() || null,
      blocked_by: who,
      stay_id: stayId,
    }))
    const { error } = await service.from('blocked_dates').upsert(rows, { onConflict: 'property_id,date' })
    if (error) {
      if (stayId) await service.from('manual_stays').delete().eq('id', stayId)
      return { error: `No se pudo bloquear: ${error.message}` }
    }
  } else {
    // Marca quién desbloquea para el historial del calendario.
    await service.from('blocked_dates').update({ blocked_by: who }).eq('property_id', propertyId).eq('source', 'manual').in('date', clean)
    const { error } = await service
      .from('blocked_dates')
      .delete()
      .eq('property_id', propertyId)
      .eq('source', 'manual')
      .in('date', clean)
    if (error) return { error: `No se pudo desbloquear: ${error.message}` }
  }

  revalidatePath(`/socios/cabana/${propertyId}/calendario`)
  revalidatePath('/admin/calendario')
  return { error: null }
}

// ---- iCal (Airbnb, Booking, otras) ------------------------------------------------
export async function partnerAddIcal(propertyId: string, _prev: Result, formData: FormData): Promise<Result> {
  const partner = await requirePartner()
  const property = await partnerProperty(partner.id, propertyId)
  if (!property) return { error: 'Esa cabaña no es tuya.' }
  const label = String(formData.get('label') || '').trim()
  const url = String(formData.get('url') || '').trim()
  if (!label) return { error: 'Ponle nombre al calendario (ej. Airbnb).' }
  if (!/^(https?|webcal):\/\//i.test(url)) return { error: 'Pega la liga completa del calendario (empieza con https://).' }

  const service = createServiceClient()
  const icalUrl = url.replace(/^webcal:\/\//i, 'https://')
  const { data: source, error } = await service
    .from('ical_sources')
    .insert({ property_id: propertyId, label, platform: guessPlatform(icalUrl), ical_url_import: icalUrl })
    .select('id')
    .single()
  if (error || !source) return { error: `No se pudo agregar: ${error?.message}` }

  const result = await syncOneIcalSource(service, source.id, propertyId, icalUrl)
  revalidatePath(`/socios/cabana/${propertyId}`)
  if (result.error) {
    return { error: `Se agregó, pero no se pudo leer todavía: ${result.error}. Revisa que la liga sea la de "exportar calendario".` }
  }
  return { error: null }
}

export async function partnerDeleteIcal(propertyId: string, sourceId: string) {
  const partner = await requirePartner()
  const property = await partnerProperty(partner.id, propertyId)
  if (!property) return
  const service = createServiceClient()
  await service.from('ical_sources').delete().eq('id', sourceId).eq('property_id', propertyId)
  // Los días que venían de ese calendario se liberan.
  await service.from('blocked_dates').delete().eq('property_id', propertyId).eq('ical_source_id', sourceId)
  revalidatePath(`/socios/cabana/${propertyId}`)
}

export async function currentPartnerOrNull() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user ? findPartnerByUserId(user.id) : null
}

// ---- Reservas por fuera: pago y cambio de cabaña ------------------------------
async function partnerStay(stayId: string) {
  const partner = await requirePartner()
  const service = createServiceClient()
  const stay = await loadStay(service, stayId)
  if (!stay || !(await partnerProperty(partner.id, stay.property_id))) return null
  return { partner, service, stay }
}

export async function partnerUpdateStayPayment(stayId: string, paid: number | null, balance: number | null): Promise<Result> {
  const ctx = await partnerStay(stayId)
  if (!ctx) return { error: 'No puedes cambiar esa reserva.' }
  const r = await updateStayPayment(ctx.service, stayId, paid, balance)
  revalidatePath('/socios/calendario')
  revalidatePath('/admin/calendario')
  return r
}

export async function partnerMoveStay(stayId: string, targetPropertyId: string): Promise<Result> {
  const ctx = await partnerStay(stayId)
  if (!ctx) return { error: 'No puedes mover esa reserva.' }
  if (!(await partnerProperty(ctx.partner.id, targetPropertyId))) return { error: 'Esa cabaña no es tuya.' }
  const r = await moveStay(ctx.service, stayId, targetPropertyId, `${ctx.partner.name} (socio)`)
  revalidatePath('/socios/calendario')
  revalidatePath('/admin/calendario')
  return r
}
