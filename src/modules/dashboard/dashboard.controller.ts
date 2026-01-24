import { FastifyRequest, FastifyReply } from 'fastify'

// Dashboard por usuário - será implementado futuramente
export class DashboardController {
  async summary(request: FastifyRequest, reply: FastifyReply) {
    return reply.status(501).send({ error: 'Not implemented yet' })
  }

  async stats(request: FastifyRequest, reply: FastifyReply) {
    return reply.status(501).send({ error: 'Not implemented yet' })
  }

  async getGroups(request: FastifyRequest, reply: FastifyReply) {
    return reply.status(501).send({ error: 'Not implemented yet' })
  }
}
