import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { eq, and, isNull, desc } from 'drizzle-orm'
import { createClerkClient } from '@clerk/backend'
import { users, providerProfiles, providerServices, mediaAssets, serviceAreas, reviews } from '@poruch/db/schema'
import { CreateProviderProfile, UpdateProviderProfile, UpdateProviderSlug, UpdateServiceAreas, CreateProviderService, UpdateProviderService, ReplyToReview } from '@poruch/validators'
import type { AppEnv } from '../lib/bindings.js'
import { getDb } from '../lib/db.js'
import { success } from '../lib/response.js'
import { DomainError } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { requireMaster, resolveProvider } from '../middleware/rbac.js'
import { generateSlug } from '../lib/slug.js'

const providers = new Hono<AppEnv>()

// --- Setup (no resolveProvider — profile doesn't exist yet) ---

providers.post('/me', requireAuth, zValidator('json', CreateProviderProfile), async (c) => {
  const db = getDb(c)
  const userId = c.get('userId')

  // Find or create user record
  let user = await db.query.users.findFirst({
    where: eq(users.clerkId, userId),
  })

  if (!user) {
    // User may not exist yet if webhook hasn't fired
    const [created] = await db.insert(users).values({
      clerkId: userId,
      role: 'client',
    }).returning()
    user = created
  }

  if (!user) throw new Error('Failed to create user')

  // Check if profile already exists
  const existing = await db.query.providerProfiles.findFirst({
    where: and(eq(providerProfiles.userId, user.id), isNull(providerProfiles.deletedAt)),
  })
  if (existing) throw DomainError.validation('Профіль вже створено')

  const body = c.req.valid('json')
  const slug = generateSlug(body.name)

  const [profile] = await db.insert(providerProfiles).values({
    userId: user.id,
    slug,
    name: body.name,
    categoryId: body.categoryId,
    cityId: body.cityId,
    description: body.description,
    phone: body.phone,
    status: 'draft',
  }).returning()

  if (!profile) throw new Error('Failed to create provider profile')

  // Upgrade user role to master in DB
  if (user.role !== 'master') {
    await db.update(users).set({ role: 'master', updatedAt: new Date() }).where(eq(users.id, user.id))
  }

  // Upgrade role in Clerk so next token already has role=master
  if (!userId.startsWith('demo_')) {
    try {
      const clerk = createClerkClient({ secretKey: c.env.CLERK_SECRET_KEY })
      await clerk.users.updateUserMetadata(userId, {
        publicMetadata: { role: 'master' },
      })
    } catch (err) {
      console.error('Failed to update Clerk metadata:', err)
    }
  }

  // Return full profile with relations
  const full = await db.query.providerProfiles.findFirst({
    where: eq(providerProfiles.id, profile.id),
    with: {
      category: true,
      city: true,
      services: true,
      serviceAreas: { with: { district: true } },
    },
  })

  return success(c, full, 201)
})

// --- All other routes require existing profile ---

providers.use('*', requireAuth, requireMaster, resolveProvider)

providers.get('/me', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!

  const profile = await db.query.providerProfiles.findFirst({
    where: and(eq(providerProfiles.id, providerId), isNull(providerProfiles.deletedAt)),
    with: {
      category: true,
      city: true,
      services: { where: eq(providerServices.isActive, true) },
      serviceAreas: { with: { district: true } },
    },
  })
  if (!profile) throw DomainError.notFound('Provider profile not found')

  return success(c, profile)
})

providers.patch('/me', zValidator('json', UpdateProviderProfile), async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const body = c.req.valid('json')

  const [updated] = await db
    .update(providerProfiles)
    .set({ ...body, updatedAt: new Date() })
    .where(and(eq(providerProfiles.id, providerId), isNull(providerProfiles.deletedAt)))
    .returning()

  if (!updated) throw DomainError.notFound('Provider profile not found')

  // Return full profile with relations (same as GET /me)
  const profile = await db.query.providerProfiles.findFirst({
    where: and(eq(providerProfiles.id, providerId), isNull(providerProfiles.deletedAt)),
    with: {
      category: true,
      city: true,
      services: { where: eq(providerServices.isActive, true) },
      serviceAreas: { with: { district: true } },
    },
  })

  return success(c, profile)
})

providers.patch('/me/slug', zValidator('json', UpdateProviderSlug), async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const { slug } = c.req.valid('json')

  // Check uniqueness
  const existing = await db.query.providerProfiles.findFirst({
    where: and(eq(providerProfiles.slug, slug), isNull(providerProfiles.deletedAt)),
    columns: { id: true },
  })
  if (existing && existing.id !== providerId) {
    throw DomainError.validation('Це посилання вже зайняте')
  }

  await db
    .update(providerProfiles)
    .set({ slug, updatedAt: new Date() })
    .where(eq(providerProfiles.id, providerId))

  const profile = await db.query.providerProfiles.findFirst({
    where: and(eq(providerProfiles.id, providerId), isNull(providerProfiles.deletedAt)),
    with: {
      category: true,
      city: true,
      services: { where: eq(providerServices.isActive, true) },
      serviceAreas: { with: { district: true } },
    },
  })

  return success(c, profile)
})

providers.post('/me/publish', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!

  const profile = await db.query.providerProfiles.findFirst({
    where: and(eq(providerProfiles.id, providerId), isNull(providerProfiles.deletedAt)),
    with: { services: true },
  })

  if (!profile) throw DomainError.notFound('Provider profile not found')
  if (!profile.name || !profile.categoryId || !profile.cityId) {
    throw DomainError.validation('Profile must have name, category, and city before publishing')
  }
  if (!profile.services.length) {
    throw DomainError.validation('Profile must have at least one service before publishing')
  }

  const [updated] = await db
    .update(providerProfiles)
    .set({ status: 'published', updatedAt: new Date() })
    .where(eq(providerProfiles.id, profile.id))
    .returning()

  return success(c, updated)
})

providers.get('/me/services', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!

  const services = await db.query.providerServices.findMany({
    where: eq(providerServices.providerId, providerId),
    orderBy: (s, { asc }) => [asc(s.sortOrder)],
  })

  return success(c, services)
})

providers.post('/me/services', zValidator('json', CreateProviderService), async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const body = c.req.valid('json')

  // Limit active services to 20
  const activeServices = await db.query.providerServices.findMany({
    where: and(eq(providerServices.providerId, providerId), eq(providerServices.isActive, true)),
    columns: { id: true },
  })
  if (activeServices.length >= 20) {
    throw DomainError.validation('Максимум 20 активних послуг')
  }

  if (body.priceType === 'on_request' && body.priceAmount !== null) {
    throw DomainError.validation('Price amount must be null for "on_request" price type')
  }
  if (body.priceType !== 'on_request' && (body.priceAmount === null || body.priceAmount === undefined)) {
    throw DomainError.validation('Price amount is required for "fixed" and "from" price types')
  }

  const [service] = await db
    .insert(providerServices)
    .values({ ...body, providerId })
    .returning()

  return success(c, service, 201)
})

providers.patch('/me/services/:id', zValidator('json', UpdateProviderService), async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const serviceId = c.req.param('id')
  const body = c.req.valid('json')

  const [updated] = await db
    .update(providerServices)
    .set({ ...body, updatedAt: new Date() })
    .where(and(eq(providerServices.id, serviceId), eq(providerServices.providerId, providerId)))
    .returning()

  if (!updated) throw DomainError.notFound('Service not found')

  return success(c, updated)
})

providers.delete('/me/services/:id', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const serviceId = c.req.param('id')

  const [deactivated] = await db
    .update(providerServices)
    .set({ isActive: false, updatedAt: new Date() })
    .where(and(eq(providerServices.id, serviceId), eq(providerServices.providerId, providerId)))
    .returning()

  if (!deactivated) throw DomainError.notFound('Service not found')

  return success(c, { deleted: true })
})

// --- Service areas ---

providers.get('/me/areas', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!

  const areas = await db.query.serviceAreas.findMany({
    where: eq(serviceAreas.providerId, providerId),
    with: { district: true },
  })

  return success(c, areas.map((a) => ({
    id: a.id,
    districtId: a.district.id,
    nameUk: a.district.nameUk,
  })))
})

providers.put('/me/areas', zValidator('json', UpdateServiceAreas), async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const { districtIds } = c.req.valid('json')

  // Delete existing and insert new (neon-http doesn't support transactions)
  await db.delete(serviceAreas).where(eq(serviceAreas.providerId, providerId))

  if (districtIds.length > 0) {
    try {
      await db.insert(serviceAreas).values(
        districtIds.map((districtId) => ({ providerId, districtId }))
      )
    } catch (err) {
      // Insert failed after delete — attempt to restore
      console.error('Failed to insert service areas, data may be lost for provider:', providerId, err)
      throw DomainError.validation('Не вдалося зберегти райони. Спробуйте ще раз.')
    }
  }

  // Return updated list
  const areas = await db.query.serviceAreas.findMany({
    where: eq(serviceAreas.providerId, providerId),
    with: { district: true },
  })

  return success(c, areas.map((a) => ({
    id: a.id,
    districtId: a.district.id,
    nameUk: a.district.nameUk,
  })))
})

// --- Photo upload ---

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_SIZE = 5 * 1024 * 1024 // 5MB

providers.post('/me/photo', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const r2 = c.env.R2
  if (!r2) throw DomainError.validation('File storage not configured')

  const formData = await c.req.formData()
  const file = formData.get('file')
  if (!file || typeof (file as any).arrayBuffer !== 'function') {
    throw DomainError.validation('File is required')
  }
  const f = file as unknown as { type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }
  if (!ALLOWED_TYPES.includes(f.type)) {
    throw DomainError.validation('Only JPEG, PNG and WebP images are allowed')
  }
  if (f.size > MAX_SIZE) {
    throw DomainError.validation('File size must be under 5MB')
  }

  // Read old photo URL before uploading new one
  const profile = await db.query.providerProfiles.findFirst({
    where: eq(providerProfiles.id, providerId),
    columns: { photoUrl: true },
  })

  const ext = f.type.split('/')[1] === 'jpeg' ? 'jpg' : f.type.split('/')[1]
  const r2Key = `providers/${providerId}/photo-${crypto.randomUUID()}.${ext}`

  await r2.put(r2Key, await f.arrayBuffer(), {
    httpMetadata: { contentType: f.type },
  })

  const photoUrl = `/media/${r2Key}`
  await db.update(providerProfiles)
    .set({ photoUrl, updatedAt: new Date() })
    .where(eq(providerProfiles.id, providerId))

  // Delete old photo from R2 after DB is updated (best-effort)
  if (profile?.photoUrl) {
    const oldKey = profile.photoUrl.replace(/^\/media\//, '')
    await r2.delete(oldKey).catch(() => {})
  }

  return success(c, { photoUrl })
})

providers.delete('/me/photo', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const r2 = c.env.R2

  const profile = await db.query.providerProfiles.findFirst({
    where: eq(providerProfiles.id, providerId),
    columns: { photoUrl: true },
  })
  if (profile?.photoUrl && r2) {
    const key = profile.photoUrl.replace(/^\/media\//, '')
    await r2.delete(key).catch(() => {})
  }

  await db.update(providerProfiles)
    .set({ photoUrl: null, updatedAt: new Date() })
    .where(eq(providerProfiles.id, providerId))

  return success(c, { deleted: true })
})

providers.get('/me/media', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!

  const media = await db.query.mediaAssets.findMany({
    where: eq(mediaAssets.providerId, providerId),
    orderBy: (m, { asc }) => [asc(m.sortOrder)],
  })

  return success(c, media)
})

providers.post('/me/media', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const r2 = c.env.R2
  if (!r2) throw DomainError.validation('File storage not configured')

  const formData = await c.req.formData()
  const file = formData.get('file')
  if (!file || typeof (file as any).arrayBuffer !== 'function') {
    throw DomainError.validation('File is required')
  }
  const f = file as unknown as { type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }
  if (!ALLOWED_TYPES.includes(f.type)) {
    throw DomainError.validation('Only JPEG, PNG and WebP images are allowed')
  }
  if (f.size > MAX_SIZE) {
    throw DomainError.validation('File size must be under 5MB')
  }

  // Limit gallery to 10 photos
  const existing = await db.query.mediaAssets.findMany({
    where: eq(mediaAssets.providerId, providerId),
    columns: { id: true },
  })
  if (existing.length >= 10) {
    throw DomainError.validation('Maximum 10 gallery photos allowed')
  }

  const ext = f.type.split('/')[1] === 'jpeg' ? 'jpg' : f.type.split('/')[1]
  const r2Key = `providers/${providerId}/gallery-${crypto.randomUUID()}.${ext}`

  await r2.put(r2Key, await f.arrayBuffer(), {
    httpMetadata: { contentType: f.type },
  })

  const url = `/media/${r2Key}`
  const [asset] = await db.insert(mediaAssets).values({
    providerId,
    r2Key,
    url,
    mimeType: f.type,
    sizeBytes: f.size,
    sortOrder: existing.length,
  }).returning()

  // Post-insert check: if a concurrent request pushed us over the limit, roll back
  const totalAfter = await db.query.mediaAssets.findMany({
    where: eq(mediaAssets.providerId, providerId),
    columns: { id: true },
  })
  if (totalAfter.length > 10 && asset) {
    await db.delete(mediaAssets).where(eq(mediaAssets.id, asset.id))
    await r2.delete(r2Key).catch(() => {})
    throw DomainError.validation('Maximum 10 gallery photos allowed')
  }

  return success(c, asset, 201)
})

providers.delete('/me/media/:id', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const assetId = c.req.param('id')
  const r2 = c.env.R2

  const asset = await db.query.mediaAssets.findFirst({
    where: and(eq(mediaAssets.id, assetId), eq(mediaAssets.providerId, providerId)),
  })
  if (!asset) throw DomainError.notFound('Media not found')

  if (r2) {
    await r2.delete(asset.r2Key).catch(() => {})
  }

  await db.delete(mediaAssets).where(eq(mediaAssets.id, assetId))

  return success(c, { deleted: true })
})

// --- Відгуки ---

providers.get('/me/reviews', async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!

  const providerReviews = await db.query.reviews.findMany({
    where: eq(reviews.providerId, providerId),
    with: {
      clientContact: { columns: { name: true } },
      booking: { columns: { id: true }, with: { service: { columns: { name: true } } } },
    },
    orderBy: [desc(reviews.createdAt)],
  })

  return success(c, providerReviews)
})

providers.patch('/me/reviews/:id/reply', zValidator('json', ReplyToReview), async (c) => {
  const db = getDb(c)
  const providerId = c.get('providerId')!
  const reviewId = c.req.param('id')
  const body = c.req.valid('json')

  const review = await db.query.reviews.findFirst({
    where: and(eq(reviews.id, reviewId), eq(reviews.providerId, providerId)),
  })

  if (!review) throw DomainError.notFound('Відгук не знайдено')

  if (review.providerReply) {
    throw DomainError.conflict('Ви вже відповіли на цей відгук')
  }

  const [updated] = await db
    .update(reviews)
    .set({
      providerReply: body.reply,
      providerRepliedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(reviews.id, reviewId))
    .returning()

  return success(c, updated)
})

export default providers
