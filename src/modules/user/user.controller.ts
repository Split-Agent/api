import { FastifyRequest, FastifyReply } from 'fastify'

export class UserController {
  async findAll(request: FastifyRequest, reply: FastifyReply) {
    return { message: 'findAll' }
  }

  async findOne(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    return { message: 'findOne', id: request.params.id }
  }

  async update(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    return { message: 'update', id: request.params.id }
  }

  async remove(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    return { message: 'remove', id: request.params.id }
  }
}
