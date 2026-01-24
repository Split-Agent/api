import { z } from 'zod'

export const loginSchema = z.object({
  email: z.email('Invalid email format')
})

export type LoginDTO = z.infer<typeof loginSchema>
