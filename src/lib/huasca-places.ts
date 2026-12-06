// Lugares de la zona que se muestran en el mapa junto a las cabañas.
// Coordenadas tomadas de Google Maps (dic-2026).

export type MapPlace = {
  name: string
  lat: number
  lng: number
  note: string
  name_en?: string
  note_en?: string
}

export const HUASCA_PLACES: MapPlace[] = [
  { name: 'Centro de Huasca', lat: 20.2035, lng: -98.5764, note: 'Pueblo Mágico: plaza, parroquia, mercado y restaurantes.', name_en: 'Huasca town center', note_en: 'Magic Town: main square, parish church, market and restaurants.' },
  { name: 'Prismas Basálticos', lat: 20.2346, lng: -98.5641, note: 'Columnas de roca volcánica y cascadas. Abierto todos los días.', name_en: 'Basaltic Prisms', note_en: 'Volcanic rock columns and waterfalls. Open every day.' },
  { name: 'Hacienda Santa María Regla', lat: 20.2383, lng: -98.5621, note: 'Hacienda minera del siglo XVIII con recorridos guiados.', note_en: '18th-century mining hacienda with guided tours.' },
  { name: 'Hacienda San Miguel Regla', lat: 20.2189, lng: -98.5604, note: 'Hacienda histórica junto al lago, con restaurante.', note_en: 'Historic hacienda by the lake, with a restaurant.' },
  { name: 'Bosque de las Truchas', lat: 20.217, lng: -98.5574, note: 'Pesca de trucha, lanchas y comida a la orilla del lago.', name_en: 'Bosque de las Truchas (trout forest)', note_en: 'Trout fishing, boats and lakeside food.' },
  { name: 'Presa San Antonio', lat: 20.2282, lng: -98.5633, note: 'Presa rodeada de bosque, buena para caminar.', name_en: 'San Antonio dam', note_en: 'Dam surrounded by forest, nice for walks.' },
  { name: 'Peña del Aire', lat: 20.2778, lng: -98.5176, note: 'Mirador sobre la barranca, tirolesa y columpio extremo.', note_en: 'Viewpoint over the canyon, zipline and extreme swing.' },
  { name: 'Real del Monte', lat: 20.1405, lng: -98.6726, note: 'Pueblo Mágico minero, famoso por sus pastes.', note_en: 'Mining Magic Town, famous for its pastes (pasties).' },
  { name: 'Peñas Cargadas', lat: 20.1148, lng: -98.6268, note: 'Rocas gigantes en equilibrio. Abre sábado y domingo.', name_en: 'Peñas Cargadas (balancing rocks)', note_en: 'Giant balancing rocks. Open Saturday and Sunday.' },
  { name: 'Mineral del Chico', lat: 20.2157, lng: -98.7311, note: 'Pueblo Mágico en el bosque, con miradores y senderos.', note_en: 'Magic Town in the forest, with viewpoints and trails.' },
]

// Hasta dónde se puede mover el mapa: de Mineral del Chico a Peña del Aire.
export const HUASCA_BOUNDS: [[number, number], [number, number]] = [
  [20.095, -98.765],
  [20.295, -98.495],
]

// Liga de Google Maps para llegar a un punto.
export function directionsUrl(lat: number, lng: number) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
}

// Saca las coordenadas de una liga de Google Maps (incluidas las cortas
// maps.app.goo.gl, que se siguen hasta la liga larga). Devuelve null si no
// las encuentra.
//
// Ojo: muchas ligas compartidas desde el celular llevan solo el nombre y el
// id del lugar, sin coordenadas en la dirección. En ese caso se abre la
// página del lugar y se leen de los datos del lugar que Google carga ahí.
const COORD_PATTERNS = [
  /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, // pin del lugar
  /\/search\/(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/, // punto suelto
  /[?&](?:q|query|destination|ll)=(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/,
  /@(-?\d+\.\d+),(-?\d+\.\d+)/, // centro de la vista
]

// Solo se aceptan puntos dentro de México: si Google no reconoce el lugar,
// a veces devuelve el centro del país del servidor (Finlandia).
function inMexico(lat: number, lng: number) {
  return lat > 14.3 && lat < 32.9 && lng > -118.6 && lng < -86.5
}

// Para datos que no vienen escritos en la liga (vista centrada de Google):
// solo se aceptan en la zona de Huasca y alrededores, para no guardar un
// punto genérico (por ejemplo, el centro del país) si Google no ubica el lugar.
function inHidalgoArea(lat: number, lng: number) {
  return lat > 19.6 && lat < 21.0 && lng > -99.5 && lng < -97.8
}

function findCoords(text: string) {
  for (const re of COORD_PATTERNS) {
    const m = text.match(re)
    if (m) {
      const lat = Number(m[1])
      const lng = Number(m[2])
      if (Number.isFinite(lat) && Number.isFinite(lng) && inMexico(lat, lng)) return { lat, lng }
    }
  }
  return null
}

// En la página del lugar viene una liga a "/maps/preview/place?..." que
// regresa los datos del lugar, con el mapa centrado en él.
async function coordsFromPreview(html: string, base: string, headers: Record<string, string>) {
  const m = html.match(/href="(\/maps\/preview\/place\?[^"]+)"/)
  if (!m) return null
  const url = new URL(m[1].replace(/&amp;/g, '&'), base)
  url.searchParams.set('gl', 'mx')
  const res = await fetch(url.toString(), { headers, signal: AbortSignal.timeout(8000) })
  if (!res.ok) return null
  const text = await res.text()
  // La vista del mapa viene centrada en el lugar: [[altura, lng, lat], ...
  const camera = text.match(/\[\[\d+(?:\.\d+)?,(-?\d+\.\d+),(-?\d+\.\d+)\]/)
  if (camera && inHidalgoArea(Number(camera[2]), Number(camera[1]))) return { lat: Number(camera[2]), lng: Number(camera[1]) }
  // Si no, el primer par lat,lng que caiga en la zona.
  for (const hit of text.matchAll(/(-?\d{1,2}\.\d{4,}),(-?\d{2,3}\.\d{4,})/g)) {
    const lat = Number(hit[1])
    const lng = Number(hit[2])
    if (inHidalgoArea(lat, lng)) return { lat, lng }
  }
  return null
}

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Accept-Language': 'es-MX,es;q=0.9',
  // El servidor está en Europa: sin esto Google manda a su página de cookies.
  Cookie: 'CONSENT=YES+cb; SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVzIAEaBgiA_LyaBg',
}

export async function coordsFromMapsLink(link: string | null | undefined): Promise<{ lat: number; lng: number } | null> {
  if (!link) return null
  const start = link.trim()
  if (!/^https?:\/\//i.test(start)) return null
  // Primero sin parecer navegador (así Google contesta con redirecciones
  // normales); si no sale, como navegador.
  for (const headers of [{ 'Accept-Language': 'es-MX,es;q=0.9' }, BROWSER_HEADERS]) {
    const found = await followMapsLink(start, headers)
    if (found) return found
  }
  return null
}

async function followMapsLink(start: string, headers: Record<string, string>) {
  let url = start
  try {
    for (let i = 0; i < 8; i++) {
      const direct = findCoords(decodeURIComponent(url))
      if (direct) return direct
      const res = await fetch(url, { redirect: 'manual', headers, signal: AbortSignal.timeout(8000) })
      const next = res.headers.get('location')
      if (next && res.status >= 300 && res.status < 400) {
        url = new URL(next, url).toString()
        continue
      }
      if (!res.ok) return null
      const html = await res.text()
      const fromPreview = await coordsFromPreview(html, url, headers)
      if (fromPreview) return fromPreview
      const inHtml = findCoords(html)
      if (inHtml && inHidalgoArea(inHtml.lat, inHtml.lng)) return inHtml
      // Página intermedia con la liga real escrita adentro.
      const link = html.match(/https:\/\/www\.google\.[a-z.]+\/maps\/[^"'\s<>\\]+/)
      if (link && link[0] !== url) {
        url = link[0].replace(/&amp;/g, '&')
        continue
      }
      return null
    }
  } catch {
    return null
  }
  return null
}
