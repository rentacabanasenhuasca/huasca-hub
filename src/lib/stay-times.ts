// Horas de entrada y salida de cada cabaña (properties.check_in_time /
// check_out_time, "HH:MM" en 24 h).
export const DEFAULT_CHECK_IN = '15:00'
export const DEFAULT_CHECK_OUT = '10:00'

/** Limpia lo que llega de un <input type="time">. Regresa null si no es válido. */
export function normalizeTime(v: unknown): string | null {
  const m = String(v ?? '').trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

/** "15:00" → "3:00 p.m." (es) / "3:00 PM" (en). */
export function formatTime(hhmm: string | null | undefined, lang: 'es' | 'en' = 'es') {
  const t = normalizeTime(hhmm)
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  const h12 = h % 12 === 0 ? 12 : h % 12
  const pm = h >= 12
  return lang === 'en' ? `${h12}:${String(m).padStart(2, '0')} ${pm ? 'PM' : 'AM'}` : `${h12}:${String(m).padStart(2, '0')} ${pm ? 'p.m.' : 'a.m.'}`
}
