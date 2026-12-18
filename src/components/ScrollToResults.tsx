'use client'

import { useEffect } from 'react'

// Cuando alguien llega con una búsqueda ya armada (por ejemplo, un link del
// bot con fechas y huéspedes), lo lleva directo a las cabañas disponibles.
export default function ScrollToResults() {
  useEffect(() => {
    if (window.location.hash) return
    const el = document.getElementById('resultados')
    if (!el) return
    const id = window.setTimeout(() => el.scrollIntoView({ behavior: 'auto', block: 'start' }), 50)
    return () => window.clearTimeout(id)
  }, [])
  return null
}
