import { FastifyRequest, FastifyReply } from 'fastify'

export class DashboardController {
  async summary(request: FastifyRequest, reply: FastifyReply) {
    return { message: 'summary' }
  }

  async stats(request: FastifyRequest, reply: FastifyReply) {
    return { message: 'stats' }
  }
}
