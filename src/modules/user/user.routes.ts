import { FastifyInstance } from 'fastify'
import { UserController } from './user.controller.js'

export async function userRoutes(app: FastifyInstance) {
  const controller = new UserController()

  app.get('/', controller.findAll.bind(controller))
  app.get('/:id', controller.findOne.bind(controller))
  app.put('/:id', controller.update.bind(controller))
  app.delete('/:id', controller.remove.bind(controller))
}
