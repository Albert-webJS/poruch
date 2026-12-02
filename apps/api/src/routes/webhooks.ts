import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { Webhook } from 'svix'
import { users, providerProfiles } from '@poruch/db/schema'
import type { AppEnv } from '../lib/bindings.js'
import { getDb } from '../lib/db.js'

const webhooks = new Hono<AppEnv>()

webhooks.post('/clerk', async (c) => {
  const svixId = c.req.header('svix-id')
  const svixTimestamp = c.req.header('svix-timestamp')
  const svixSignature = c.req.header('svix-signature')

  if (!svixId || !svixTimestamp || !svixSignature) {
    return c.json({ error: 'Missing svix headers' }, 400)
  }

  const webhookSecret = c.env.CLERK_WEBHOOK_SECRET
  if (!webhookSecret) {
    console.error('CLERK_WEBHOOK_SECRET is not configured')
    return c.json({ error: 'Webhook not configured' }, 500)
  }

  const rawBody = await c.req.text()
  let payload: { type: string; data: Record<string, any> }

  try {
    const wh = new Webhook(webhookSecret)
    payload = wh.verify(rawBody, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    }) as unknown as typeof payload
  } catch {
    return c.json({ error: 'Invalid signature' }, 401)
  }

  const { type, data } = payload
  const db = getDb(c)

  const cached = await c.env.KV?.get(`webhook:${svixId}`)
  if (cached) return c.json({ received: true })

  switch (type) {
    case 'user.created': {
      const role = data.public_metadata?.role ?? 'client'

      await db.insert(users).values({
        clerkId: data.id,
        email: data.email_addresses?.[0]?.email_address,
        phone: data.phone_numbers?.[0]?.phone_number,
        role,
      }).onConflictDoNothing()
      break
    }

    case 'user.updated': {
      await db
        .update(users)
        .set({
          email: data.email_addresses?.[0]?.email_address,
          phone: data.phone_numbers?.[0]?.phone_number,
          role: data.public_metadata?.role ?? 'client',
          updatedAt: new Date(),
        })
        .where(eq(users.clerkId, data.id))
      break
    }

    case 'user.deleted': {
      const user = await db.query.users.findFirst({
        where: eq(users.clerkId, data.id),
      })
      if (user) {
        await db
          .update(providerProfiles)
          .set({ deletedAt: new Date(), status: 'suspended' })
          .where(eq(providerProfiles.userId, user.id))
      }
      break
    }
  }

  await c.env.KV?.put(`webhook:${svixId}`, '1', { expirationTtl: 7 * 24 * 60 * 60 })

  return c.json({ received: true })
})

export default webhooks
