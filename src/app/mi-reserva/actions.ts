'use server'

// "Mi reserva": el huésped encuentra sus reservas con el correo que usó al
// reservar. Para no mostrarle reservas a cualquiera que sepa un correo, le
// mandamos un link de acceso a ese correo (válido 24 h).
import { createHash, randomBytes } from 'crypto'
import { createServiceClient } from '@/lib/supabase/service'
import { sendPlainEmail } from '@/lib/partners'
import { sendBookingEmails } from '@/lib/booking-emails'
import { SITE_URL } from '@/lib/site'
import { addonsAvailableFor } from '@/lib/addons'
import { eligibleAddonsForBooking, type ExtraItem } from '@/lib/booking-extras'

type Result = { error: string | null }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function likeEscape(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`)
}

export async function requestBookingAccess(rawEmail: string, lang: 'es' | 'en'): Promise<Result> {
  const email = String(rawEmail ?? '').trim().toLowerCase()
  if (!EMAIL_RE.test(email) || email.length > 200) {
    return { error: lang === 'en' ? 'Please enter a valid email.' : 'Escribe un correo válido.' }
  }
  const service = createServiceClient()

  // Máximo 5 links por correo por hora (evita que alguien llene el buzón).
  const hourAgo = new Date(Date.now() - 3600_000).toISOString()
  const { count } = await service
    .from('guest_access_links')
    .select('id', { count: 'exact', head: true })
    .eq('email', email)
    .gte('created_at', hourAgo)
  if ((count ?? 0) >= 5) return { error: null }

  const { data: bookings } = await service
    .from('bookings')
    .select('id')
    .ilike('guest_email', likeEscape(email))
    .limit(1)
  // Siempre respondemos lo mismo, haya o no reservas, para no revelar
  // qué correos tienen reservas.
  if (!bookings || bookings.length === 0) return { error: null }

  const token = randomBytes(24).toString('base64url')
  await service.from('guest_access_links').insert({
    email,
    token_hash: hashToken(token),
    expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
  })
  const link = `${SITE_URL}${lang === 'en' ? '/en' : ''}/mi-reserva/${token}`
  const button = (label: string) =>
    `<a href="${link}" style="display:inline-block;background:#c9a227;color:#1d2a3a;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600;">${label}</a>`
  await sendPlainEmail(
    email,
    lang === 'en' ? 'Your Huasca Retreats booking' : 'Tu reserva en Huasca Retreats',
    lang === 'en'
      ? [
          'Hi! Here is your link to see your booking details:',
          button('See my booking'),
          'The link works for 24 hours. If you didn’t ask for it, just ignore this email.',
        ]
      : [
          '¡Hola! Aquí está tu link para ver los datos de tu reserva:',
          button('Ver mi reserva'),
          'El link funciona durante 24 horas. Si tú no lo pediste, ignora este correo.',
        ]
  )
  return { error: null }
}

/** Revisa el token y regresa el correo al que pertenece (o null). */
export async function emailForToken(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null
  const service = createServiceClient()
  const { data } = await service
    .from('guest_access_links')
    .select('email, expires_at')
    .eq('token_hash', hashToken(token))
    .maybeSingle()
  if (!data || new Date(data.expires_at as string).getTime() < Date.now()) return null
  return data.email as string
}

// Vuelve a mandar al huésped su correo de confirmación (con instrucciones de
// llegada). Máximo una vez cada 10 minutos por link.
export async function resendConfirmation(token: string, bookingId: string, lang: 'es' | 'en'): Promise<Result> {
  const email = await emailForToken(token)
  if (!email) return { error: lang === 'en' ? 'This link expired. Ask for a new one.' : 'Este link ya venció. Pide uno nuevo.' }
  const service = createServiceClient()
  const { data: link } = await service
    .from('guest_access_links')
    .select('id, last_resend_at')
    .eq('token_hash', hashToken(token))
    .maybeSingle()
  if (link?.last_resend_at && Date.now() - new Date(link.last_resend_at as string).getTime() < 10 * 60_000) {
    return { error: lang === 'en' ? 'We just sent it. Check your inbox (and spam).' : 'Ya te lo mandamos hace un momento. Revisa tu bandeja (y spam).' }
  }
  const { data: booking } = await service
    .from('bookings')
    .select('id, guest_email, status')
    .eq('id', bookingId)
    .maybeSingle()
  if (!booking || String(booking.guest_email ?? '').trim().toLowerCase() !== email || booking.status !== 'confirmed') {
    return { error: lang === 'en' ? 'We couldn’t find that booking.' : 'No encontramos esa reserva.' }
  }
  const { data: templates } = await service
    .from('email_templates')
    .select('id')
    .eq('recipient_type', 'guest')
    .eq('trigger_event', 'booking_created')
  const ids = (templates ?? []).map((t) => t.id as string)
  if (ids.length === 0) return { error: lang === 'en' ? 'Please message us on WhatsApp.' : 'Escríbenos por WhatsApp, por favor.' }
  await sendBookingEmails(service, booking.id as string, ids, [email])
  await service.from('guest_access_links').update({ last_resend_at: new Date().toISOString() }).eq('id', link!.id)
  return { error: null }
}

// El huésped agrega extras a su reserva desde "Mi reserva": se crea un cobro
// (booking_extra_requests) y se le lleva a /pagar-extras para pagarlo con
// tarjeta. En cabañas de socio el socio recibe su precio completo.
export async function createGuestExtras(
  token: string,
  bookingId: string,
  picks: { addonId: string; quantity: number }[],
  lang: 'es' | 'en'
): Promise<{ error: string | null; payUrl?: string }> {
  const en = lang === 'en'
  const email = await emailForToken(token)
  if (!email) return { error: en ? 'This link expired. Ask for a new one.' : 'Este link ya venció. Pide uno nuevo.' }
  const service = createServiceClient()
  const { data: booking } = await service
    .from('bookings')
    .select('id, guest_email, status, check_in, partner_id, property_id, properties(id, host_id, partner_id)')
    .eq('id', bookingId)
    .maybeSingle()
  const prop = booking ? ((Array.isArray(booking.properties) ? booking.properties[0] : booking.properties) as { id: string; host_id: string; partner_id: string | null } | null) : null
  if (!booking || !prop || String(booking.guest_email ?? '').trim().toLowerCase() !== email || booking.status !== 'confirmed') {
    return { error: en ? 'We couldn’t find that booking.' : 'No encontramos esa reserva.' }
  }
  if (!addonsAvailableFor(booking.check_in as string)) {
    return { error: en ? 'Extras must be added at least 2 days before arrival. Message us on WhatsApp.' : 'Los extras se agregan con al menos 2 días de anticipación. Escríbenos por WhatsApp.' }
  }
  const addons = await eligibleAddonsForBooking(prop)
  const byId = new Map(addons.map((a) => [a.id, a]))
  const items: ExtraItem[] = []
  for (const p of picks) {
    const a = byId.get(p.addonId)
    const qty = Math.round(Number(p.quantity))
    if (!a || !Number.isFinite(qty) || qty <= 0) continue
    const quantity = a.unit === 'flat' ? 1 : Math.min(a.max_quantity, Math.max(a.min_quantity, qty))
    items.push({
      addon_id: a.id,
      name: a.name,
      quantity,
      unit_price_mxn: a.guest_price,
      partner_unit_price_mxn: a.partner_price,
      subtotal_mxn: a.guest_price * quantity,
    })
  }
  if (items.length === 0) return { error: en ? 'Choose at least one extra.' : 'Elige al menos un extra.' }
  const total = items.reduce((s, i) => s + i.subtotal_mxn, 0)
  const payToken = randomBytes(18).toString('base64url')
  const { error } = await service.from('booking_extra_requests').insert({
    token: payToken,
    booking_id: booking.id,
    partner_id: prop.partner_id,
    items,
    total_mxn: total,
  })
  if (error) return { error: en ? 'Something went wrong. Please try again.' : 'Algo falló. Intenta de nuevo.' }
  return { error: null, payUrl: `${en ? '/en' : ''}/pagar-extras/${payToken}` }
}
