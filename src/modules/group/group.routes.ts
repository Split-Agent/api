import { FastifyInstance } from 'fastify'
import { GroupController } from './group.controller.js'

export async function groupRoutes(app: FastifyInstance) {
  const controller = new GroupController()

  app.get('/', controller.findAll.bind(controller))
  app.get('/:id', controller.findOne.bind(controller))
  app.get('/:id/members', controller.getMembers.bind(controller))
  app.post('/:id/members', controller.addMember.bind(controller))
  app.delete('/:id/members/:userId', controller.removeMember.bind(controller))
}
