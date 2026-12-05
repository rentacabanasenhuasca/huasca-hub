// Lugares de la zona que se muestran en el mapa junto a las cabañas.
// Coordenadas tomadas de Google Maps (dic-2026).

export type MapPlace = {
  name: string
  lat: number
  lng: number
  note: string
}

export const HUASCA_PLACES: MapPlace[] = [
  { name: 'Centro de Huasca', lat: 20.2035, lng: -98.5764, note: 'Pueblo Mágico: plaza, parroquia, mercado y restaurantes.' },
  { name: 'Prismas Basálticos', lat: 20.2346, lng: -98.5641, note: 'Columnas de roca volcánica y cascadas. Abierto todos los días.' },
  { name: 'Hacienda Santa María Regla', lat: 20.2383, lng: -98.5621, note: 'Hacienda minera del siglo XVIII con recorridos guiados.' },
  { name: 'Hacienda San Miguel Regla', lat: 20.2189, lng: -98.5604, note: 'Hacienda histórica junto al lago, con restaurante.' },
  { name: 'Bosque de las Truchas', lat: 20.217, lng: -98.5574, note: 'Pesca de trucha, lanchas y comida a la orilla del lago.' },
  { name: 'Presa San Antonio', lat: 20.2282, lng: -98.5633, note: 'Presa rodeada de bosque, buena para caminar.' },
  { name: 'Peña del Aire', lat: 20.2778, lng: -98.5176, note: 'Mirador sobre la barranca, tirolesa y columpio extremo.' },
  { name: 'Real del Monte', lat: 20.1405, lng: -98.6726, note: 'Pueblo Mágico minero, famoso por sus pastes.' },
  { name: 'Peñas Cargadas', lat: 20.1148, lng: -98.6268, note: 'Rocas gigantes en equilibrio. Abre sábado y domingo.' },
  { name: 'Mineral del Chico', lat: 20.2157, lng: -98.7311, note: 'Pueblo Mágico en el bosque, con miradores y senderos.' },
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
export async function coordsFromMapsLink(link: string | null | undefined): Promise<{ lat: number; lng: number } | null> {
  if (!link) return null
  let url = link.trim()
  try {
    for (let i = 0; i < 4 && /goo\.gl|app\.goo/.test(url); i++) {
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(6000) })
      const next = res.headers.get('location')
      if (!next) break
      url = next
    }
  } catch {
    return null
  }
  const decoded = decodeURIComponent(url)
  const patterns = [
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, // pin del lugar
    /\/search\/(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/, // punto suelto
    /[?&](?:q|query|destination|ll)=(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/,
    /@(-?\d+\.\d+),(-?\d+\.\d+)/, // centro de la vista
  ]
  for (const re of patterns) {
    const m = decoded.match(re)
    if (m) {
      const lat = Number(m[1])
      const lng = Number(m[2])
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng }
    }
  }
  return null
}
