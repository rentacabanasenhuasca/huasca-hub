// Programa de lealtad por cumpleaños: el día del cumpleaños de cada huésped
// (el que dejó al reservar) le mandamos un correo de felicitación con un
// código personal de 15% de descuento. Uno por persona por año.
//
// Corre solo cada hora desde instrumentation.ts y manda a partir de las
// 9 a.m. (hora de México). La tabla birthday_gifts evita mandar dos veces.
import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/lib/supabase/service'
import { sendEmail } from '@/lib/email'
import { wrapBrandedEmail } from '@/lib/booking-emails'
import { LOGO_CID, LOGO_PNG_BASE64 } from '@/lib/email-logo'
import { todayInMexicoStr } from '@/lib/dates'
import { SITE_URL } from '@/lib/site'
import { escapeHtml, notifyAdmin } from '@/lib/partners'
import { birthdayProperties } from '@/lib/birthday-scope'

export const BIRTHDAY_DISCOUNT_PCT = 15
// Hasta cuántos días después del cumpleaños puede ser la llegada.
export const BIRTHDAY_VALID_DAYS = 120
const SEND_FROM_HOUR = 9

function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function longDate(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function mexicoHour() {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', hour: 'numeric', hourCycle: 'h23' }).format(new Date()))
}

function firstName(name: string | null | undefined) {
  return (name ?? '').trim().split(/\s+/)[0] || ''
}

function codeFor(name: string | null | undefined) {
  const base =
    firstName(name)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z]/g, '')
      .toUpperCase()
      .slice(0, 8) || 'FELIZ'
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  let tail = ''
  for (let i = 0; i < 4; i++) tail += chars[Math.floor(Math.random() * chars.length)]
  return `CUMPLE-${base}-${tail}`
}

export function birthdayEmailHtml(name: string | null | undefined, code: string, validUntil: string, cabins: string[]) {
  const first = escapeHtml(firstName(name))
  const body = `
    <p style="margin:0 0 16px 0;font-size:16px;">¡Feliz cumpleaños${first ? `, ${first}` : ''}! 🎂</p>
    <p style="margin:0 0 16px 0;">Hoy es tu día y en Huasca Retreats queremos celebrarte. Gracias por haber elegido descansar con nosotros en el bosque.</p>
    <p style="margin:0 0 12px 0;">Como regalo, tienes <strong>${BIRTHDAY_DISCOUNT_PCT}% de descuento</strong> en tu próxima estancia:</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px 0;width:100%;">
      <tr><td align="center" style="background:#f3ede0;border:2px dashed #c9a24a;border-radius:12px;padding:18px;">
        <span style="font-size:13px;color:#6b6459;">Tu código</span><br />
        <span style="font-size:24px;font-weight:700;letter-spacing:2px;color:#141c15;">${escapeHtml(code)}</span>
      </td></tr>
    </table>
    <p style="margin:0 0 16px 0;">Escríbelo al reservar en huascaretreats.com, en "¿Tienes un código de descuento?". Es válido para llegadas hasta el <strong>${longDate(validUntil)}</strong> y se usa una sola vez.</p>
    <p style="margin:0 0 16px 0;font-size:14px;"><strong>Aplica en:</strong> ${cabins.map(escapeHtml).join(', ')}. No aplica en las demás cabañas del sitio.</p>
    <p style="margin:0 0 20px 0;text-align:center;">
      <a href="${SITE_URL}/#buscar" style="display:inline-block;background:#141c15;color:#f3ede0;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:999px;">Elegir mi escapada</a>
    </p>
    <p style="margin:0 0 16px 0;">Que tengas un día increíble. Te esperamos en Huasca.</p>
    <p style="margin:0;font-size:12px;color:#6b6459;">Te escribimos porque nos compartiste tu cumpleaños al reservar. Si prefieres no recibir este regalo, responde a este correo y te quitamos de la lista.</p>`
  return wrapBrandedEmail(body)
}

async function sendBirthdayEmail(to: string, name: string | null, code: string, validUntil: string, cabins: string[]) {
  return sendEmail({
    to: [to],
    subject: `¡Feliz cumpleaños${firstName(name) ? `, ${firstName(name)}` : ''}! Un regalo de Huasca Retreats 🎂`,
    html: birthdayEmailHtml(name, code, validUntil, cabins),
    attachments: [{ filename: 'huasca-retreats.png', content: Buffer.from(LOGO_PNG_BASE64, 'base64'), cid: LOGO_CID, contentType: 'image/png' }],
  })
}

// Correo de muestra (con un código de ejemplo que no sirve) para que el
// anfitrión vea cómo le llega al huésped.
export async function sendBirthdaySample(hostId: string, to: string, name: string) {
  const cabins = await birthdayProperties(createServiceClient(), hostId)
  return sendBirthdayEmail(to, name, 'CUMPLE-EJEMPLO-0000', addDays(todayInMexicoStr(), BIRTHDAY_VALID_DAYS), cabins.map((p) => p.name))
}

async function createCode(supabase: SupabaseClient, hostId: string, name: string | null, today: string) {
  const validUntil = addDays(today, BIRTHDAY_VALID_DAYS)
  // Un código sin cabañas asignadas sirve en todas, también en las de socios:
  // si no hay lista, mejor no crear el código.
  const own = await birthdayProperties(supabase, hostId)
  if (own.length === 0) throw new Error('No hay cabañas donde aplique el regalo')
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = codeFor(name)
    const { data: clash } = await supabase.from('discount_codes').select('id').eq('host_id', hostId).ilike('code', code).maybeSingle()
    if (clash) continue
    const { data, error } = await supabase
      .from('discount_codes')
      .insert({
        host_id: hostId,
        code,
        description: `Regalo de cumpleaños${name ? ` para ${name}` : ''}`,
        discount_type: 'percent',
        discount_value: BIRTHDAY_DISCOUNT_PCT,
        valid_from: today,
        valid_until: validUntil,
        max_uses: 1,
        // Se activa hasta que ya tiene sus cabañas asignadas.
        active: false,
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(error?.message ?? 'No se pudo crear el código')
    const { error: linkError } = await supabase
      .from('discount_code_properties')
      .insert(own.map((p) => ({ discount_code_id: data.id, property_id: p.id })))
    if (linkError) throw new Error(linkError.message)
    const { error: activeError } = await supabase.from('discount_codes').update({ active: true }).eq('id', data.id)
    if (activeError) throw new Error(activeError.message)
    return { id: data.id as string, code, validUntil, cabins: own.map((p) => p.name) }
  }
  throw new Error('No se pudo generar un código único')
}

type BirthdayRow = {
  guest_email: string | null
  guest_name: string | null
  check_in: string
  properties: { host_id: string } | { host_id: string }[] | null
}

export async function processBirthdayGifts(opts: { ignoreHour?: boolean } = {}) {
  if (!opts.ignoreHour && mexicoHour() < SEND_FROM_HOUR) return { sent: 0, skipped: 'temprano' }
  const supabase = createServiceClient()
  const today = todayInMexicoStr()
  const year = Number(today.slice(0, 4))
  const mmdd = today.slice(5)
  // Quien nació el 29 de febrero recibe su regalo el 1 de marzo en años no bisiestos.
  const leap = new Date(`${year}-02-29T12:00:00Z`).getUTCMonth() === 1
  const days = mmdd === '03-01' && !leap ? ['03-01', '02-29'] : [mmdd]

  const { data } = await supabase
    .from('bookings')
    .select('guest_email, guest_name, check_in, properties!inner(host_id)')
    .eq('status', 'confirmed')
    .in('guest_birthday', days)
    .not('guest_email', 'is', null)
    .order('check_in', { ascending: false })
  const rows = (data ?? []) as unknown as BirthdayRow[]

  const seen = new Set<string>()
  let sent = 0
  const names: string[] = []
  for (const r of rows) {
    const email = (r.guest_email ?? '').trim().toLowerCase()
    const prop = Array.isArray(r.properties) ? r.properties[0] : r.properties
    if (!email || !/\S+@\S+\.\S+/.test(email) || !prop) continue
    const key = `${prop.host_id}|${email}`
    if (seen.has(key)) continue
    seen.add(key)

    // Reserva el lugar del año: si ya existe, ya se mandó (o se intentó).
    const { data: gift, error: giftError } = await supabase
      .from('birthday_gifts')
      .upsert({ host_id: prop.host_id, guest_email: email, guest_name: r.guest_name, year }, { onConflict: 'host_id,guest_email,year', ignoreDuplicates: true })
      .select('id')
      .maybeSingle()
    if (giftError || !gift) continue

    try {
      const created = await createCode(supabase, prop.host_id, r.guest_name, today)
      const result = await sendBirthdayEmail(email, r.guest_name, created.code, created.validUntil, created.cabins)
      await supabase
        .from('birthday_gifts')
        .update({
          discount_code_id: created.id,
          code: created.code,
          sent_at: result.ok ? new Date().toISOString() : null,
          error: result.ok ? null : result.error,
        })
        .eq('id', gift.id)
      if (result.ok) {
        sent++
        names.push(`${r.guest_name ?? email} (${created.code})`)
      }
    } catch (e) {
      await supabase.from('birthday_gifts').update({ error: (e as Error).message }).eq('id', gift.id)
    }
  }

  if (sent > 0) {
    await notifyAdmin(`🎂 Hoy mandamos ${sent} regalo${sent === 1 ? '' : 's'} de cumpleaños`, [
      `Les mandamos su felicitación con ${BIRTHDAY_DISCOUNT_PCT}% de descuento a:`,
      names.map((n) => `• ${escapeHtml(n)}`).join('<br />'),
      `Puedes verlos en <a href="${SITE_URL}/admin/cumpleanos">${SITE_URL}/admin/cumpleanos</a>.`,
    ])
  }
  return { sent }
}
