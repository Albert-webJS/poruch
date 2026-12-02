import type { MetadataRoute } from 'next'
import { api } from '@/lib/api'

const BASE_URL = 'https://poruch.app'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Use a single timestamp for the entire sitemap generation
  const now = new Date()

  const entries: MetadataRoute.Sitemap = [
    {
      url: BASE_URL,
      changeFrequency: 'daily',
      priority: 1,
    },
  ]

  try {
    const categories = await api.getCategories()
    for (const cat of categories) {
      entries.push({
        url: `${BASE_URL}/services/${cat.slug}`,
        changeFrequency: 'daily',
        priority: 0.8,
      })
    }
  } catch {}

  try {
    const providers = await api.getProviders()
    for (const p of providers) {
      entries.push({
        url: `${BASE_URL}/p/${p.slug}`,
        lastModified: now,
        changeFrequency: 'weekly',
        priority: 0.6,
      })
    }
  } catch {}

  return entries
}
