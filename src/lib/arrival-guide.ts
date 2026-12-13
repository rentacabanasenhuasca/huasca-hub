// Guía de llegada (campo "Cómo llegar" + link de Google Maps de cada cabaña)
// lista para mandarse al huésped por WhatsApp.
export function arrivalGuideText(o: {
  guestName?: string | null
  propertyName: string
  instructions?: string | null
  mapsLink?: string | null
  checkIn?: string | null
}) {
  const first = (o.guestName ?? '').trim().split(/\s+/)[0] ?? ''
  const parts = [
    `¡Hola${first ? ` ${first}` : ''}! Te compartimos la guía para llegar a ${o.propertyName}${o.checkIn ? ` (llegada ${o.checkIn})` : ''}:`,
  ]
  if (o.instructions?.trim()) parts.push(o.instructions.trim())
  if (o.mapsLink?.trim()) parts.push(`📍 Ubicación: ${o.mapsLink.trim()}`)
  parts.push('Cualquier duda en el camino, escríbenos por aquí. ¡Buen viaje!')
  return parts.join('\n\n')
}

export function hasArrivalGuide(instructions?: string | null, mapsLink?: string | null) {
  return Boolean(instructions?.trim() || mapsLink?.trim())
}

/** wa.me con el número del huésped (10 dígitos → se le agrega el 52 de México). */
export function whatsappTo(phone: string | null | undefined, text: string) {
  const digits = (phone ?? '').replace(/\D/g, '')
  const to = digits.length === 10 ? `52${digits}` : digits
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`
}
