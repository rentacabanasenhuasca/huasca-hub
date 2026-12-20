'use client'

import { useEffect, useRef, type DependencyList, type RefObject } from 'react'
import { useRouter } from 'next/navigation'

// Búsqueda en vivo: cuando el huésped cambia las fechas o el número de
// personas, se vuelve a calcular la página (precio, disponibilidad) sin
// recargarla y sin que tenga que presionar "Actualizar" / "Ver precio".
//
// Solo actúa si ya hay llegada y salida, y si el formulario busca en esta
// misma página — la barra de búsqueda de arriba en otra página no saca al
// huésped de donde está; ahí sigue siendo con el botón.
export function useLiveSearch(ref: RefObject<HTMLElement | null>, deps: DependencyList, enabled = true) {
  const router = useRouter()
  const isFirst = useRef(true)
  useEffect(() => {
    // La primera vez solo se están mostrando los valores que ya venían en la URL.
    if (isFirst.current) {
      isFirst.current = false
      return
    }
    if (!enabled) return
    const form = ref.current?.closest('form')
    if (!form) return
    // Pequeña espera: si da varios clics seguidos en "+", se calcula una sola vez.
    const id = window.setTimeout(() => {
      const data = new FormData(form)
      const checkin = data.get('checkin')
      const checkout = data.get('checkout')
      if (!checkin || !checkout || String(checkout) <= String(checkin)) return
      const target = new URL(form.getAttribute('action') || window.location.href, window.location.href)
      if (target.pathname !== window.location.pathname) return
      const params = new URLSearchParams()
      for (const [k, v] of data) if (typeof v === 'string' && v !== '') params.append(k, v)
      router.replace(`${target.pathname}?${params.toString()}`, { scroll: false })
    }, 450)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled])
}
