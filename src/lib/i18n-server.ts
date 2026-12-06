import 'server-only'
import { headers } from 'next/headers'
import { LANG_HEADER, type Lang } from './i18n'

/** Idioma de la petición actual (lo pone proxy.ts para las rutas /en). */
export async function getLang(): Promise<Lang> {
  const h = await headers()
  return h.get(LANG_HEADER) === 'en' ? 'en' : 'es'
}
