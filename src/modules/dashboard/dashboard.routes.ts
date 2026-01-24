import { FastifyInstance } from 'fastify'
import { DashboardController } from './dashboard.controller.js'

export async function dashboardRoutes(app: FastifyInstance) {
  const controller = new DashboardController()

  app.get('/summary', controller.summary.bind(controller))
  app.get('/stats', controller.stats.bind(controller))
  app.get('/groups', controller.getGroups.bind(controller))
}
