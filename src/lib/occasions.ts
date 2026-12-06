// Ocasión especial y cumpleaños que el huésped puede indicar al reservar.

export const OCCASIONS = [
  { value: 'cumpleanos', label: 'Cumpleaños', label_en: 'Birthday' },
  { value: 'aniversario', label: 'Aniversario', label_en: 'Anniversary' },
  { value: 'luna_de_miel', label: 'Luna de miel', label_en: 'Honeymoon' },
  { value: 'pedida', label: 'Pedida de mano', label_en: 'Marriage proposal' },
  { value: 'otra', label: 'Otra celebración', label_en: 'Another celebration' },
] as const

export type Occasion = (typeof OCCASIONS)[number]['value']

export const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export function occasionLabel(value: string | null | undefined) {
  return OCCASIONS.find((o) => o.value === value)?.label ?? ''
}

export function cleanOccasion(value: unknown): Occasion | null {
  const v = String(value ?? '')
  return (OCCASIONS.find((o) => o.value === v)?.value as Occasion | undefined) ?? null
}

// Cumpleaños como "MM-DD" (sin año). Devuelve null si no es una fecha real.
export function cleanBirthday(value: unknown): string | null {
  const m = String(value ?? '').match(/^(\d{1,2})-(\d{1,2})$/)
  if (!m) return null
  const month = Number(m[1])
  const day = Number(m[2])
  const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1]) return null
  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function birthdayLabel(mmdd: string | null | undefined) {
  const clean = cleanBirthday(mmdd)
  if (!clean) return ''
  const [m, d] = clean.split('-').map(Number)
  return `${d} de ${MONTHS[m - 1]}`
}

// Próxima fecha (YYYY-MM-DD) en que cae ese cumpleaños, desde `today`.
export function nextBirthday(mmdd: string, today: string) {
  const year = Number(today.slice(0, 4))
  for (const y of [year, year + 1, year + 2, year + 3, year + 4]) {
    const date = `${y}-${mmdd}`
    // 29 de febrero solo existe en años bisiestos.
    const d = new Date(`${date}T12:00:00Z`)
    if (d.toISOString().slice(0, 10) !== date) continue
    if (date >= today) return date
  }
  return null
}
