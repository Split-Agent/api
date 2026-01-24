import { FastifyRequest, FastifyReply } from 'fastify'
import { messageRepository } from './message.repository.js'

export class MessageController {
  async findByUser(request: FastifyRequest<{ Params: { userId: string } }>, reply: FastifyReply) {
    const messages = await messageRepository.findByUserId(request.params.userId)
    return messages
  }

  async findByGroup(request: FastifyRequest<{ Params: { groupId: string } }>, reply: FastifyReply) {
    const messages = await messageRepository.findByGroupId(request.params.groupId)
    return messages
  }
}
