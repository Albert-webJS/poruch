import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/pro/', '/sign-in', '/sign-up', '/booking/'],
    },
    sitemap: 'https://poruch.app/sitemap.xml',
  }
}
