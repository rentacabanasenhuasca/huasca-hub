// En Next.js 16, "middleware.ts" se renombró a "proxy.ts" (misma función).
// OJO: debe ser el ÚNICO archivo de este tipo; si además existe un
// middleware.ts en la raíz, Next no corre este.
//
// Hace tres cosas:
// 1. Modo mantenimiento (MAINTENANCE_MODE=true en Coolify): manda el tráfico
//    público a /mantenimiento. Vista previa: ?preview=huasca2026.
// 2. Idioma: /en/... es la versión en inglés del sitio público (se reescribe
//    a la ruta normal con el encabezado x-lang: en, ver src/lib/i18n.ts). Si
//    la persona eligió inglés (cookie "lang"), al abrir una página en
//    español se le manda a /en; ?lang=es la regresa a español.
// 3. Paneles (/admin, /socios, /equipo, /login): refresca la sesión de
//    Supabase y protege /admin. En el sitio público no se llama a Supabase
//    aquí, para no hacer más lenta cada página.
import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import { LANG_COOKIE, LANG_HEADER, isTranslatablePath, withLang } from '@/lib/i18n'

const ALLOWED_PREFIXES = [
  '/mantenimiento',
  '/admin',
  '/login',
  '/socios',
  '/api',
  '/_next',
  '/favicon.ico',
  '/logo.png',
  '/robots.txt',
  '/sitemap.xml',
  '/llms.txt',
]

const PREVIEW_CODE = 'huasca2026'
const PREVIEW_COOKIE = 'huasca_preview'

function maintenance(request: NextRequest): NextResponse | null {
  if (process.env.MAINTENANCE_MODE !== 'true') return null
  const { pathname, searchParams } = request.nextUrl
  if (ALLOWED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'))) return null

  if (searchParams.get('preview') === PREVIEW_CODE) {
    const url = request.nextUrl.clone()
    url.searchParams.delete('preview')
    const res = NextResponse.redirect(url)
    res.cookies.set(PREVIEW_COOKIE, PREVIEW_CODE, { maxAge: 60 * 60 * 24 * 30, httpOnly: true, sameSite: 'lax' })
    return res
  }
  if (request.cookies.get(PREVIEW_COOKIE)?.value === PREVIEW_CODE) return null

  const url = request.nextUrl.clone()
  url.pathname = '/mantenimiento'
  url.search = ''
  return NextResponse.rewrite(url)
}

export async function proxy(request: NextRequest) {
  const down = maintenance(request)
  if (down) return down

  const { pathname, search } = request.nextUrl
  const year = 60 * 60 * 24 * 365

  // ?lang=es → vuelve a español y lo recuerda (links "Ver en español").
  if (request.nextUrl.searchParams.get('lang') === 'es') {
    const url = request.nextUrl.clone()
    url.searchParams.delete('lang')
    const res = NextResponse.redirect(url)
    res.cookies.set(LANG_COOKIE, 'es', { path: '/', maxAge: year, sameSite: 'lax' })
    return res
  }

  if (pathname === '/en' || pathname.startsWith('/en/')) {
    const url = request.nextUrl.clone()
    url.pathname = pathname.slice(3) || '/'
    const headers = new Headers(request.headers)
    headers.set(LANG_HEADER, 'en')
    const res = NextResponse.rewrite(url, { request: { headers } })
    // Solo al abrir la página (no en prefetch ni llamadas internas, que
    // pueden llegar tarde y pisar a quien acaba de cambiar a español).
    if (request.cookies.get(LANG_COOKIE)?.value !== 'en' && request.headers.get('sec-fetch-dest') === 'document') {
      res.cookies.set(LANG_COOKIE, 'en', { path: '/', maxAge: year, sameSite: 'lax' })
    }
    return res
  }

  if (!isTranslatablePath(pathname)) {
    // Paneles internos: sesión de Supabase (y /admin protegido).
    if (/^\/(admin|socios|equipo|login)(\/|$)/.test(pathname)) return updateSession(request)
    return NextResponse.next()
  }

  // Preferencia guardada: solo al abrir una página completa (no en
  // prefetch ni llamadas internas).
  if (
    request.method === 'GET' &&
    request.cookies.get(LANG_COOKIE)?.value === 'en' &&
    request.headers.get('sec-fetch-dest') === 'document' &&
    !/\.[a-z0-9]+$/i.test(pathname)
  ) {
    return NextResponse.redirect(new URL(withLang('en', pathname + search), request.url))
  }

  // Una página en español nunca hereda un x-lang que venga de fuera.
  if (request.headers.has(LANG_HEADER)) {
    const headers = new Headers(request.headers)
    headers.delete(LANG_HEADER)
    return NextResponse.next({ request: { headers } })
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    /*
     * Aplica a todas las rutas excepto archivos estáticos e imágenes,
     * para no interferir con el rendimiento de assets.
     */
    '/((?!_next/static|_next/image|media/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp4)$).*)',
  ],
}
