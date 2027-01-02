// Idiomas del sitio público. El español vive en las rutas normales y el
// inglés en /en/... (proxy.ts reescribe /en/x → /x con el encabezado
// x-lang: en). Este archivo no usa next/headers para poder importarse desde
// componentes de cliente; en el servidor el idioma sale de getLang()
// (src/lib/i18n-server.ts) y en el cliente de useLang() (LangProvider).
export type Lang = 'es' | 'en'

export const LANG_COOKIE = 'lang'
export const LANG_HEADER = 'x-lang'

// Rutas que nunca se traducen (paneles internos, API, archivos).
const NO_PREFIX = /^\/(admin|socios|equipo|login|api|media|_next|mantenimiento)(\/|$)/

/** Elige el texto según el idioma: tr(lang, 'Reservar', 'Book'). */
export function tr<T>(lang: Lang, es: T, en: T): T {
  return lang === 'en' ? en : es
}

/** Agrega /en a un link interno cuando el sitio está en inglés. */
export function withLang(lang: Lang, href: string): string {
  if (lang !== 'en' || !href.startsWith('/') || href.startsWith('//')) return href
  if (href === '/en' || href.startsWith('/en/') || href.startsWith('/en?') || href.startsWith('/en#')) return href
  const path = href.split(/[?#]/)[0]
  if (NO_PREFIX.test(path)) return href
  if (path === '/') return '/en' + href.slice(1)
  return '/en' + href
}

/** Quita el /en de una ruta (para pasar a la versión en español). */
export function stripLang(path: string): string {
  if (path === '/en') return '/'
  if (path.startsWith('/en/')) return path.slice(3)
  if (path.startsWith('/en?') || path.startsWith('/en#')) return '/' + path.slice(3)
  return path
}

export function isTranslatablePath(path: string): boolean {
  return !NO_PREFIX.test(path)
}

export function dateLocale(lang: Lang): string {
  return lang === 'en' ? 'en-US' : 'es-MX'
}

/** Formato de dinero en pesos (en inglés se aclara MXN). */
export function money(lang: Lang, n: number): string {
  const v = `$${Math.round(n).toLocaleString(lang === 'en' ? 'en-US' : 'es-MX')}`
  return lang === 'en' ? `${v} MXN` : v
}

/** Texto de la base con su traducción opcional: si no hay inglés, español. */
export function pick(lang: Lang, es: string | null | undefined, en: string | null | undefined): string {
  if (lang === 'en' && en && en.trim()) return en
  return es ?? ''
}

/** canonical + hreflang de una página pública (path sin /en). */
export function langAlternates(lang: Lang, path: string) {
  return {
    canonical: withLang(lang, path),
    languages: { 'es-MX': path, en: withLang('en', path), 'x-default': path },
  }
}

// Mensajes de error que devuelve el servidor en español (pago, cupones,
// disponibilidad) → inglés, para el sitio en inglés.
const ERRORS_EN: [RegExp, string | ((m: RegExpMatchArray) => string)][] = [
  [/^Estas fechas ya no están disponibles\.?$/, 'These dates are no longer available.'],
  [/^Acepta el reglamento y las políticas para continuar\.?$/, 'Accept the house rules and policies to continue.'],
  [/^Recibimos tu pago y estamos terminando.*$/, 'We received your payment and are finishing your booking. Please don’t pay again: you’ll get an email in a few minutes, or message us on WhatsApp.'],
  [/^Este link ya no es válido\.?$/, 'This link is no longer valid.'],
  [/^Estos extras ya están pagados\.?$/, 'These extras are already paid.'],
  [/^Este cobro fue cancelado\.?$/, 'This charge was cancelled.'],
  [/^El pago no coincide con este cobro\..*$/, 'The payment doesn’t match this charge. Please message us on WhatsApp.'],
  [/^No se pudo iniciar el pago\.?$/, 'The payment could not be started.'],
  [/^El número de huéspedes no cabe en esta cabaña\.?$/, 'This cabin can’t fit that number of guests.'],
  [/^Estas fechas requieren mínimo (\d+) noches\.?$/, (m) => `These dates require a minimum of ${m[1]} nights.`],
  [/^No se pudo calcular el precio de la reserva\.?$/, 'The booking price could not be calculated.'],
  [/^Falta completar los datos del extra — (.*)$/, (m) => `Please complete your extra’s details — ${m[1]}`],
  [/^El pago todavía no se confirma\..*$/, 'The payment is not confirmed yet. Wait a moment and try again.'],
  [/^Escribe un código\.?$/, 'Enter a code.'],
  [/^Ese código no existe o ya no está activo\.?$/, 'That code does not exist or is no longer active.'],
  [/^Ese código todavía no está vigente para esas fechas\.?$/, 'That code is not valid for those dates yet.'],
  [/^Ese código ya venció\.?$/, 'That code has expired.'],
  [/^Ese código requiere mínimo (\d+) noches\.?$/, (m) => `That code requires a minimum of ${m[1]} nights.`],
  [/^Ese código ya alcanzó su límite de usos\.?$/, 'That code has reached its usage limit.'],
  [/^Ese código no aplica para esta cabaña\.?$/, 'That code does not apply to this cabin.'],
  [/^Ese código no aplica a este total\.?$/, 'That code does not apply to this total.'],
]

export function errorText(lang: Lang, msg: string): string {
  if (lang !== 'en') return msg
  for (const [re, en] of ERRORS_EN) {
    const m = msg.match(re)
    if (m) return typeof en === 'string' ? en : en(m)
  }
  return msg
}
