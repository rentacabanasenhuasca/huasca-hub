// Diagnóstico temporal: muestra qué responde Google al servidor cuando se
// sigue una liga de Google Maps. Solo para el anfitrión.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { coordsFromMapsLink } from '@/lib/huasca-places'

export const dynamic = 'force-dynamic'

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Accept-Language': 'es-MX,es;q=0.9',
  Cookie: 'CONSENT=YES+cb; SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVzIAEaBgiA_LyaBg',
}

export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data: host } = user ? await supabase.from('hosts').select('id').eq('user_id', user.id).maybeSingle() : { data: null }
  if (!host) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

  let url = req.nextUrl.searchParams.get('u') ?? ''
  const headers = req.nextUrl.searchParams.get('h') === '0' ? { 'Accept-Language': 'es-MX,es;q=0.9' } : HEADERS
  const trace: unknown[] = []
  for (let i = 0; i < 6 && url; i++) {
    try {
      const res = await fetch(url, { redirect: 'manual', headers, signal: AbortSignal.timeout(8000) })
      const loc = res.headers.get('location')
      const step: Record<string, unknown> = { url: url.slice(0, 200), status: res.status, location: loc?.slice(0, 300) ?? null }
      if (!loc || res.status < 300 || res.status >= 400) {
        const html = await res.text()
        step.length = html.length
        step.center = html.match(/center=(-?\d+\.\d+)%2C(-?\d+\.\d+)/)?.[0] ?? null
        step.at = html.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)?.[0] ?? null
        step.d3 = html.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)?.[0] ?? null
        step.init = html.match(/APP_INITIALIZATION_STATE=\[\[\[[^\]]{0,80}\]/)?.[0] ?? null
        step.title = html.match(/<title>([^<]{0,120})/)?.[1] ?? null
        step.link = html.match(/https:\/\/www\.google\.[a-z.]+\/maps\/[^"'\s<>\\]+/)?.[0]?.slice(0, 300) ?? null
        step.head = html.slice(0, 400)
        const pv = html.match(/href="(\/maps\/preview\/place\?[^"]+)"/)
        if (pv) {
          const purl = new URL(pv[1].replace(/&amp;/g, '&'), url)
          purl.searchParams.set('gl', 'mx')
          const pr = await fetch(purl.toString(), { headers, signal: AbortSignal.timeout(8000) })
          const pt = await pr.text()
          step.preview = { status: pr.status, length: pt.length, start: pt.slice(0, 300), hits: [...pt.matchAll(/(-?\d{1,3}\.\d{4,}),(-?\d{1,3}\.\d{4,})/g)].slice(0, 8).map((m) => m[0]) }
        }
        trace.push(step)
        break
      }
      trace.push(step)
      url = new URL(loc, url).toString()
    } catch (e) {
      trace.push({ url: url.slice(0, 200), error: (e as Error).message })
      break
    }
  }
  const result = await coordsFromMapsLink(req.nextUrl.searchParams.get('u'))
  return NextResponse.json({ result, trace })
}
