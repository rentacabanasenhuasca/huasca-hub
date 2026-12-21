import { unstable_cache } from 'next/cache'
import { createServiceClient } from '@/lib/supabase/service'
import { loadSitePoints } from '@/lib/sites'

/** Centros de cada sitio para las páginas públicas (se refresca cada 5 min). */
export const getSitePoints = unstable_cache(async () => loadSitePoints(createServiceClient()), ['site-points-v1'], {
  revalidate: 300,
})
