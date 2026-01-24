import { FastifyInstance } from 'fastify'
import { MessageController } from './message.controller.js'

export async function messageRoutes(app: FastifyInstance) {
  const controller = new MessageController()

  app.get('/user/:userId', controller.findByUser.bind(controller))
  app.get('/group/:groupId', controller.findByGroup.bind(controller))
}
