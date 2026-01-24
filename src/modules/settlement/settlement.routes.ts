import { FastifyInstance } from 'fastify'
import { SettlementController } from './settlement.controller.js'

export async function settlementRoutes(app: FastifyInstance) {
  const controller = new SettlementController()

  // Settlement CRUD
  app.get('/:id', controller.findOne.bind(controller))
  app.post('/', controller.create.bind(controller))
  app.put('/:id', controller.update.bind(controller))

  // Group-related settlement routes
  app.get('/group/:groupId', controller.findByGroup.bind(controller))
  app.post('/group/:groupId/calculate', controller.calculate.bind(controller))
}
