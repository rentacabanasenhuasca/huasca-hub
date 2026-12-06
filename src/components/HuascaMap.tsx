'use client'

// Mapa de las cabañas y los lugares de la zona (Huasca, haciendas, prismas,
// Real del Monte, Mineral del Chico). Usa Leaflet con mapas de OpenStreetMap
// (sin llave de Google); Leaflet se carga desde cdnjs solo cuando el mapa
// está por aparecer en pantalla, para no hacer más lenta la página.
import { useEffect, useMemo, useRef, useState } from 'react'
import { HUASCA_BOUNDS, HUASCA_PLACES, directionsUrl } from '@/lib/huasca-places'
import { useLang } from '@/components/LangProvider'
import { withLang } from '@/lib/i18n'

export type MapCabin = {
  id: string
  name: string
  slug: string
  lat: number
  lng: number
  cover: string | null
  price: number | null
}

type Props = {
  cabins: MapCabin[]
  // En la página de una cabaña: centra el mapa en ella y no muestra la lista.
  focusSlug?: string
  className?: string
  height?: number
}

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    L?: any
  }
}

const LEAFLET_JS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'
const LEAFLET_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'
let leafletPromise: Promise<any> | null = null

function loadLeaflet(): Promise<any> {
  if (window.L) return Promise.resolve(window.L)
  if (leafletPromise) return leafletPromise
  leafletPromise = new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const css = document.createElement('link')
      css.rel = 'stylesheet'
      css.href = LEAFLET_CSS
      document.head.appendChild(css)
    }
    const s = document.createElement('script')
    s.src = LEAFLET_JS
    s.async = true
    s.onload = () => resolve(window.L)
    s.onerror = () => {
      leafletPromise = null
      reject(new Error('No se pudo cargar el mapa'))
    }
    document.head.appendChild(s)
  })
  return leafletPromise
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function money(n: number) {
  return `$${Math.round(n).toLocaleString('es-MX')}`
}

function cabinPopup(group: MapCabin[], selected: string | undefined, en: boolean) {
  const sorted = selected ? [...group].sort((a, b) => (a.slug === selected ? -1 : b.slug === selected ? 1 : 0)) : group
  const items = sorted
    .map(
      (c) => `
      <li class="hr-pop-item${c.slug === selected ? ' is-selected' : ''}">
        ${c.cover ? `<img src="${esc(c.cover)}" alt="" loading="lazy" />` : '<span class="hr-pop-noimg"></span>'}
        <div>
          <a class="hr-pop-name" href="${en ? '/en' : ''}/cabanas/${esc(c.slug)}">${esc(c.name)}</a>
          ${c.price ? `<span class="hr-pop-price">${en ? 'From' : 'Desde'} ${money(c.price)} / ${en ? 'night' : 'noche'}</span>` : ''}
        </div>
      </li>`
    )
    .join('')
  const first = group[0]
  return `
    <div class="hr-pop">
      ${group.length > 1 ? `<p class="hr-pop-title">${group.length} ${en ? 'cabins at this spot' : 'cabañas en este punto'}</p>` : ''}
      <ul class="hr-pop-list">${items}</ul>
      <a class="hr-pop-dir" href="${directionsUrl(first.lat, first.lng)}" target="_blank" rel="noopener noreferrer">${en ? 'Directions in Google Maps' : 'Cómo llegar en Google Maps'}</a>
    </div>`
}

export default function HuascaMap({ cabins, focusSlug, className = '', height = 560 }: Props) {
  const lang = useLang()
  const en = lang === 'en'
  const boxRef = useRef<HTMLDivElement>(null)
  const mapEl = useRef<HTMLDivElement>(null)
  const mapRef = useRef<any>(null)
  const cabinLayer = useRef<any>(null)
  const groupsRef = useRef<{ marker: any; cabins: MapCabin[] }[]>([])
  const [visible, setVisible] = useState(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [locked, setLocked] = useState(false)

  const located = useMemo(() => cabins.filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng)), [cabins])
  const filtered = useMemo(() => {
    const q = query
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .trim()
    if (!q) return located
    return located.filter((c) =>
      c.name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .includes(q)
    )
  }, [located, query])

  // Carga el mapa solo cuando está cerca de verse.
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true)
          io.disconnect()
        }
      },
      { rootMargin: '400px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible || !mapEl.current || mapRef.current) return
    let cancelled = false
    loadLeaflet()
      .then((L) => {
        if (cancelled || !mapEl.current) return
        const touch = window.matchMedia('(pointer: coarse)').matches
        const map = L.map(mapEl.current, {
          maxBounds: HUASCA_BOUNDS,
          maxBoundsViscosity: 1,
          minZoom: 11,
          maxZoom: 18,
          scrollWheelZoom: false,
          dragging: !touch,
          zoomControl: true,
          attributionControl: true,
        })
        mapRef.current = map
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(map)

        // Rueda del mouse: solo después de dar clic en el mapa, para no
        // atrapar el scroll de la página.
        map.on('click', () => map.scrollWheelZoom.enable())
        map.on('mouseout', () => map.scrollWheelZoom.disable())
        if (touch) setLocked(true)

        // Lugares de la zona
        for (const p of HUASCA_PLACES) {
          const icon = L.divIcon({ className: 'hr-place', html: '<span></span>', iconSize: [14, 14], iconAnchor: [7, 7] })
          L.marker([p.lat, p.lng], { icon, keyboard: true, title: en ? p.name_en ?? p.name : p.name })
            .bindTooltip(esc(en ? p.name_en ?? p.name : p.name), { direction: 'right', offset: [8, 0], className: 'hr-place-label', permanent: true })
            .bindPopup(
              `<div class="hr-pop"><p class="hr-pop-name">${esc(en ? p.name_en ?? p.name : p.name)}</p><p class="hr-pop-note">${esc(en ? p.note_en ?? p.note : p.note)}</p><a class="hr-pop-dir" href="${directionsUrl(p.lat, p.lng)}" target="_blank" rel="noopener noreferrer">${en ? 'Directions in Google Maps' : 'Cómo llegar en Google Maps'}</a></div>`
            )
            .addTo(map)
        }

        cabinLayer.current = L.layerGroup().addTo(map)

        const box = mapEl.current
        const setZoomClass = () => box.classList.toggle('hr-zoom-low', map.getZoom() < 13)
        map.on('zoomend', () => {
          setZoomClass()
          drawCabins()
        })

        // Agrupa las cabañas que en pantalla quedan encimadas.
        function drawCabins(openSlug?: string) {
          cabinLayer.current.clearLayers()
          groupsRef.current = []
          const groups: { pt: any; cabins: MapCabin[] }[] = []
          for (const c of located) {
            const pt = map.latLngToLayerPoint([c.lat, c.lng])
            const g = groups.find((x) => x.pt.distanceTo(pt) < 34)
            if (g) g.cabins.push(c)
            else groups.push({ pt, cabins: [c] })
          }
          for (const g of groups) {
            const lat = g.cabins.reduce((s, c) => s + c.lat, 0) / g.cabins.length
            const lng = g.cabins.reduce((s, c) => s + c.lng, 0) / g.cabins.length
            const focus = focusSlug && g.cabins.some((c) => c.slug === focusSlug)
            const label = g.cabins.length === 1 ? esc(g.cabins[0].name) : `${g.cabins.length} cabañas`
            const icon = L.divIcon({
              className: `hr-cabin${focus ? ' is-focus' : ''}`,
              html: `<span>${label}</span>`,
              iconSize: null,
              iconAnchor: [0, 0],
            })
            const marker = L.marker([lat, lng], { icon, keyboard: true, title: label, riseOnHover: true, zIndexOffset: focus ? 1000 : 500 })
              .bindPopup(cabinPopup(g.cabins, focusSlug, en), { maxWidth: 300, minWidth: 240 })
              .addTo(cabinLayer.current)
            groupsRef.current.push({ marker, cabins: g.cabins })
            if (openSlug && g.cabins.some((c) => c.slug === openSlug)) {
              marker.setPopupContent(cabinPopup(g.cabins, openSlug, en))
              marker.openPopup()
            }
          }
        }
        ;(map as any)._hrDraw = drawCabins

        // Vista inicial
        const focus = focusSlug ? located.find((c) => c.slug === focusSlug) : null
        if (focus) {
          map.setView([focus.lat, focus.lng], 13)
        } else if (located.length) {
          const pts = [...located.map((c) => [c.lat, c.lng]), [20.2035, -98.5764], [20.2346, -98.5641]]
          map.fitBounds(pts, { padding: [40, 40], maxZoom: 14 })
        } else {
          map.fitBounds(HUASCA_BOUNDS)
        }
        setZoomClass()
        drawCabins()
        setReady(true)
      })
      .catch(() => setFailed(true))
    return () => {
      cancelled = true
    }
  }, [visible, located, focusSlug])

  useEffect(
    () => () => {
      mapRef.current?.remove()
      mapRef.current = null
    },
    []
  )

  function showCabin(c: MapCabin) {
    const map = mapRef.current
    if (!map) return
    let done = false
    const open = () => {
      if (done) return
      done = true
      ;(map as any)._hrDraw?.(c.slug)
    }
    map.once('moveend', open)
    window.setTimeout(open, 1300)
    map.flyTo([c.lat, c.lng], 16, { duration: 0.8 })
    if (window.matchMedia('(max-width: 767px)').matches) mapEl.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  function showAll() {
    mapRef.current?.flyToBounds(HUASCA_BOUNDS, { duration: 0.8 })
  }

  function unlock() {
    mapRef.current?.dragging.enable()
    setLocked(false)
  }

  const mapBox = (
    <div className="relative overflow-hidden rounded-lg border border-[#ddd6c8] bg-[#e9e1d2]" style={{ height }}>
      <div ref={mapEl} className="hr-map h-full w-full" aria-label={en ? 'Map of the cabins and places in Huasca' : 'Mapa de las cabañas y lugares de Huasca'} role="region" />
      {!ready && !failed && <p className="absolute inset-0 flex items-center justify-center text-sm text-[#6f6d5c]">{en ? 'Loading map…' : 'Cargando mapa…'}</p>}
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-[#6f6d5c]">
          {en ? 'The map could not load. Check your connection and reload the page.' : 'No se pudo cargar el mapa. Revisa tu conexión y vuelve a abrir la página.'}
        </p>
      )}
      {ready && locked && (
        <button
          type="button"
          onClick={unlock}
          className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-navy-deep/90 px-4 py-2 text-xs font-medium text-[#f8f6f1] shadow"
        >
          {en ? 'Tap here to move the map' : 'Toca aquí para mover el mapa'}
        </button>
      )}
      {ready && !focusSlug && (
        <button
          type="button"
          onClick={showAll}
          className="absolute right-3 top-3 z-[500] rounded-md border border-[#ddd6c8] bg-white px-3 py-1.5 text-xs font-semibold text-navy-deep shadow-sm hover:bg-[#f8f6f1]"
        >
          {en ? 'Show the whole area' : 'Ver toda la zona'}
        </button>
      )}
    </div>
  )

  return (
    <div ref={boxRef} className={className}>
      <MapStyles />
      {focusSlug ? (
        mapBox
      ) : (
        <div className="grid gap-5 md:grid-cols-[300px_1fr]">
          <div className="order-2 md:order-1">
            <label htmlFor="hr-map-search" className="mb-2 block text-sm font-semibold">
              {en ? 'Find your cabin' : 'Busca tu cabaña'}
            </label>
            <input
              id="hr-map-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={en ? 'Cabin name' : 'Nombre de la cabaña'}
              className="w-full rounded-md border border-[#ddd6c8] bg-white px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-gold"
            />
            <ul className="mt-3 max-h-[300px] overflow-y-auto md:max-h-[480px]">
              {filtered.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => showCabin(c)}
                    className="flex w-full items-center gap-3 border-b border-[#ddd6c8] py-2.5 text-left hover:bg-white/60 focus-visible:bg-white/60"
                  >
                    {c.cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.cover} alt="" loading="lazy" className="h-11 w-14 shrink-0 rounded object-cover" />
                    ) : (
                      <span className="h-11 w-14 shrink-0 rounded bg-[#ddd6c8]" />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{c.name}</span>
                      {c.price ? <span className="block text-xs text-[#6f6d5c]">{en ? 'From' : 'Desde'} {money(c.price)} / {en ? 'night' : 'noche'}</span> : null}
                    </span>
                  </button>
                </li>
              ))}
              {filtered.length === 0 && <li className="py-3 text-sm text-[#6f6d5c]">{en ? 'No cabin with that name.' : 'Ninguna cabaña con ese nombre.'}</li>}
            </ul>
          </div>
          <div className="order-1 md:order-2">{mapBox}</div>
        </div>
      )}
    </div>
  )
}

function MapStyles() {
  return (
    <style>{`
      .hr-map { font-family: inherit; }
      .hr-map .leaflet-control-attribution { font-size: 10px; }
      .hr-cabin { background: none; border: 0; }
      .hr-cabin span {
        display: inline-block; transform: translate(-50%, -100%); margin-top: -6px;
        white-space: nowrap; background: #141c15; color: #f8f6f1; font-weight: 600; font-size: 12px;
        padding: 5px 10px; border-radius: 999px; box-shadow: 0 2px 6px rgba(0,0,0,.25); position: relative;
      }
      .hr-cabin span::after {
        content: ''; position: absolute; left: 50%; bottom: -5px; transform: translateX(-50%);
        border: 5px solid transparent; border-top-color: #141c15; border-bottom: 0;
      }
      .hr-cabin.is-focus span { background: #a4512f; }
      .hr-cabin.is-focus span::after { border-top-color: #a4512f; }
      .hr-place span {
        display: block; width: 14px; height: 14px; border-radius: 50%;
        background: #c9a24a; border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.35);
      }
      .hr-place-label {
        background: rgba(255,255,255,.92); border: 0; box-shadow: 0 1px 3px rgba(0,0,0,.2);
        color: #141c15; font-weight: 600; font-size: 11px; padding: 2px 6px;
      }
      .hr-place-label::before { display: none; }
      .hr-zoom-low .hr-place-label { display: none; }
      .hr-pop { font-family: inherit; color: #141c15; }
      .hr-pop-title { margin: 0 0 6px; font-weight: 700; font-size: 13px; }
      .hr-pop-list { list-style: none; margin: 0; padding: 0; max-height: 220px; overflow-y: auto; }
      .hr-pop-item { display: flex; gap: 10px; align-items: center; padding: 5px 0; border-bottom: 1px solid #eee7da; }
      .hr-pop-item.is-selected .hr-pop-name { color: #a4512f; }
      .hr-pop-item img, .hr-pop-noimg { width: 56px; height: 42px; object-fit: cover; border-radius: 4px; flex-shrink: 0; background: #e9e1d2; }
      .hr-pop .hr-pop-name { display: block; font-weight: 700; font-size: 14px; color: #141c15; text-decoration: none; margin: 0; }
      .hr-pop a.hr-pop-name:hover { text-decoration: underline; }
      .hr-pop-price { font-size: 12px; color: #6f6d5c; }
      .hr-pop-note { margin: 4px 0 0; font-size: 13px; color: #6f6d5c; }
      .hr-pop .hr-pop-dir { display: inline-block; margin-top: 8px; font-size: 12px; font-weight: 600; color: #141c15; text-decoration: underline; }
    `}</style>
  )
}
