'use client'

import { createContext, useContext } from 'react'
import { usePathname } from 'next/navigation'
import { LANG_COOKIE, stripLang, isTranslatablePath, withLang, type Lang } from '@/lib/i18n'

const LangContext = createContext<Lang>('es')

export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>
}

export function useLang(): Lang {
  return useContext(LangContext)
}

/** Botón ES | EN fijo arriba a la derecha (solo en el sitio público). */
export function LangSwitch() {
  const lang = useLang()
  const pathname = usePathname() || '/'
  if (!isTranslatablePath(stripLang(pathname))) return null

  function go(target: Lang) {
    if (target === lang) return
    document.cookie = `${LANG_COOKIE}=${target}; path=/; max-age=31536000; samesite=lax`
    const path = stripLang(window.location.pathname)
    if (target === 'en') {
      window.location.href = withLang('en', path + window.location.search + window.location.hash)
      return
    }
    // A español: ?lang=es hace que el servidor guarde la preferencia (y
    // quita el parámetro), así ninguna petición pendiente la regresa a inglés.
    const qs = new URLSearchParams(window.location.search)
    qs.set('lang', 'es')
    window.location.href = `${path}?${qs.toString()}${window.location.hash}`
  }

  const btn = (l: Lang, label: string) => (
    <button
      type="button"
      onClick={() => go(l)}
      aria-pressed={lang === l}
      className={`px-3 py-2 text-sm font-semibold transition ${
        lang === l ? 'bg-navy-deep text-cream' : 'text-navy-deep hover:bg-navy-deep/10'
      }`}
    >
      {label}
    </button>
  )

  return (
    <div
      role="group"
      aria-label={lang === 'en' ? 'Language' : 'Idioma'}
      className="fixed bottom-5 left-5 z-40 flex overflow-hidden rounded-full border border-navy-deep/20 bg-[#f8f6f1]/95 shadow-sm backdrop-blur"
    >
      {btn('es', 'ES')}
      {btn('en', 'EN')}
    </div>
  )
}

/** Ruta actual con el /en correcto (sirva o no usePathname la ruta reescrita). */
export function useLangPathname(): string {
  const lang = useLang()
  const pathname = usePathname() || '/'
  return withLang(lang, stripLang(pathname))
}
