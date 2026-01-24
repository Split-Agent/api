import { FastifyRequest, FastifyReply } from 'fastify'

export class AuthController {
  async login(request: FastifyRequest, reply: FastifyReply) {
    return { message: 'login' }
  }

  async register(request: FastifyRequest, reply: FastifyReply) {
    return { message: 'register' }
  }

  async logout(request: FastifyRequest, reply: FastifyReply) {
    return { message: 'logout' }
  }
}
