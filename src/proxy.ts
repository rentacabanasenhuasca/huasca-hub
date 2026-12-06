// En Next.js 16, "middleware.ts" se renombró a "proxy.ts" (misma función).
// Aquí refrescamos la sesión de Supabase y protegemos /admin. Además maneja
// el idioma: /en/... es la versión en inglés del sitio público (se reescribe
// a la ruta normal con el encabezado x-lang: en), y si la persona eligió
// inglés (cookie "lang"), al entrar a una página en español se le manda a /en.
import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import { LANG_COOKIE, LANG_HEADER, isTranslatablePath, withLang } from '@/lib/i18n'

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  // ?lang=es → vuelve a español y lo recuerda (links "Ver en español").
  if (request.nextUrl.searchParams.get('lang') === 'es') {
    const url = request.nextUrl.clone()
    url.searchParams.delete('lang')
    const res = NextResponse.redirect(url)
    res.cookies.set(LANG_COOKIE, 'es', { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
    return res
  }

  if (pathname === '/en' || pathname.startsWith('/en/')) {
    const url = request.nextUrl.clone()
    url.pathname = pathname.slice(3) || '/'
    const headers = new Headers(request.headers)
    headers.set(LANG_HEADER, 'en')
    const res = NextResponse.rewrite(url, { request: { headers } })
    if (request.cookies.get(LANG_COOKIE)?.value !== 'en') {
      res.cookies.set(LANG_COOKIE, 'en', { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
    }
    return res
  }

  // Preferencia guardada: solo al abrir una página completa (no en
  // prefetch ni llamadas internas) y solo en el sitio público.
  if (
    request.method === 'GET' &&
    request.cookies.get(LANG_COOKIE)?.value === 'en' &&
    request.headers.get('sec-fetch-dest') === 'document' &&
    isTranslatablePath(pathname) &&
    !/\.[a-z0-9]+$/i.test(pathname)
  ) {
    const url = request.nextUrl.clone()
    const target = withLang('en', pathname + search)
    return NextResponse.redirect(new URL(target, url))
  }

  // Las páginas en español no deben heredar un x-lang que venga de fuera.
  if (request.headers.has(LANG_HEADER)) {
    const headers = new Headers(request.headers)
    headers.delete(LANG_HEADER)
    return NextResponse.next({ request: { headers } })
  }

  return updateSession(request)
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
