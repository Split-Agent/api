import { FastifyRequest, FastifyReply } from 'fastify'

export class GroupController {
  async findAll(request: FastifyRequest, reply: FastifyReply) {
    return { message: 'findAll groups' }
  }

  async findOne(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    return { message: 'findOne group', id: request.params.id }
  }

  async getMembers(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    return { message: 'getMembers', groupId: request.params.id }
  }

  async addMember(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    return { message: 'addMember', groupId: request.params.id }
  }

  async removeMember(request: FastifyRequest<{ Params: { id: string; userId: string } }>, reply: FastifyReply) {
    return { message: 'removeMember', groupId: request.params.id, userId: request.params.userId }
  }
}
