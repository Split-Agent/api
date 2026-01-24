import { FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import { loginSchema } from './login/login.schema.js'
import { loginService } from './login/login.service.js'

export class AuthController {
  async login(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { email } = loginSchema.parse(request.body)

      const result = await loginService.execute({ email })
      return result
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.status(400).send({ error: error.issues[0].message })
      }
      if (error instanceof Error && error.message === 'User not found') {
        return reply.status(404).send({ error: 'User not found' })
      }
      return reply.status(500).send({ error: 'Internal server error' })
    }
  }
}
