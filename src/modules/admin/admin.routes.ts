import { FastifyInstance } from 'fastify'
import { AdminController } from './admin.controller.js'

export async function adminRoutes(app: FastifyInstance) {
  const controller = new AdminController()

  // Admin dashboard routes (dados globais de todos os usuários)
  app.get('/dashboard/summary', controller.summary.bind(controller))
  app.get('/dashboard/stats', controller.stats.bind(controller))
  app.get('/dashboard/groups', controller.getGroups.bind(controller))
  app.get('/transactions', controller.getTransactions.bind(controller))
}
