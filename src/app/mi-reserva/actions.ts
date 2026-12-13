'use server'

// "Mi reserva": el huésped encuentra sus reservas con el correo que usó al
// reservar. Para no mostrarle reservas a cualquiera que sepa un correo, le
// mandamos un link de acceso a ese correo (válido 24 h).
import { createHash, randomBytes } from 'crypto'
import { createServiceClient } from '@/lib/supabase/service'
import { sendPlainEmail } from '@/lib/partners'
import { sendBookingEmails } from '@/lib/booking-emails'
import { SITE_URL } from '@/lib/site'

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
