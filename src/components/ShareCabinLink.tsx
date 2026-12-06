'use client'

// Botones para compartir el link de una cabaña: "Copiar link", WhatsApp y
// (en celular) el menú de compartir del teléfono. Si no se pasa `url`, usa
// la dirección actual de la página (incluye fechas y huéspedes si los hay).
import { useState } from 'react'

export default function ShareCabinLink({
  url,
  title,
  en = false,
  extraLinks = [],
  className = '',
}: {
  url?: string
  title: string
  en?: boolean
  // Links adicionales para copiar (ej. la versión en inglés en el admin).
  extraLinks?: { label: string; url: string }[]
  className?: string
}) {
  const [copied, setCopied] = useState<string | null>(null)
  const current = () => url ?? window.location.href

  async function copy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      window.prompt(en ? 'Copy the link:' : 'Copia el link:', value)
      return
    }
    setCopied(key)
    setTimeout(() => setCopied(null), 2000)
  }

  async function share() {
    const link = current()
    if (navigator.share) {
      try {
        await navigator.share({ title, url: link })
        return
      } catch {
        return
      }
    }
    copy(link, 'main')
  }

  const btn =
    'inline-flex items-center gap-1.5 rounded-full border border-stone/25 bg-white px-3.5 py-1.5 text-sm font-medium text-navy-deep transition hover:border-navy-deep'

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <button type="button" onClick={() => copy(current(), 'main')} className={btn}>
        🔗 {copied === 'main' ? (en ? 'Link copied ✓' : 'Link copiado ✓') : en ? 'Copy link' : 'Copiar link'}
      </button>
      {extraLinks.map((l) => (
        <button key={l.url} type="button" onClick={() => copy(l.url, l.url)} className={btn}>
          {copied === l.url ? (en ? 'Copied ✓' : 'Copiado ✓') : l.label}
        </button>
      ))}
      <button
        type="button"
        onClick={() =>
          window.open(`https://wa.me/?text=${encodeURIComponent(`${title}: ${current()}`)}`, '_blank', 'noopener,noreferrer')
        }
        className={btn}
      >
        WhatsApp
      </button>
      <button type="button" onClick={share} className={`${btn} sm:hidden`}>
        {en ? 'Share' : 'Compartir'}
      </button>
    </div>
  )
}
