import { z } from 'zod'

export const CreateReview = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(1000).optional(),
})

export type CreateReview = z.infer<typeof CreateReview>

export const ReplyToReview = z.object({
  reply: z.string().min(1).max(1000),
})

export type ReplyToReview = z.infer<typeof ReplyToReview>
