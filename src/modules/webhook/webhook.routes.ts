import { FastifyInstance } from 'fastify'
import { WebhookController } from './webhook.controller.js'

export async function webhookRoutes(app: FastifyInstance) {
  const controller = new WebhookController()

  app.post('/:provider', controller.handle.bind(controller))
}
