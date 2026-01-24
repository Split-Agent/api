import { FastifyInstance } from 'fastify'
import { AuthController } from './auth.controller.js'

export async function authRoutes(app: FastifyInstance) {
  const controller = new AuthController()

  app.post('/login', {
    schema: {
      tags: ['Auth'],
      body: {
        type: 'object',
        required: ['email'],
        properties: {
          email: { type: 'string', format: 'email', description: 'User email' }
        }
      },
      response: {
        200: {
          type: 'object',
          properties: {
            token: { type: 'string' },
            user: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                email: { type: 'string' },
                pix_key: { type: 'string', nullable: true }
              }
            }
          }
        }
      }
    },
    handler: controller.login.bind(controller)
  })
}
