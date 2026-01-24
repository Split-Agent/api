import Fastify from 'fastify'
import cors from '@fastify/cors'
import swagger from '@fastify/swagger'
import { healthRoutes } from './modules/health/health.routes.js'

export async function buildApp() {
  process.env.TZ = 'America/Sao_Paulo'
  process.env.LAST_DEPLOY = new Date().toISOString()

  const app = Fastify({
    logger: true
  })

  await app.register(cors)

  await app.register(swagger, {
    openapi: {
      info: {
        title: 'Split Agent API',
        version: '1.0.0'
      }
    }
  })

  await app.register(import('@scalar/fastify-api-reference'), {
    routePrefix: '/docs'
  })

  await app.register(healthRoutes, { prefix: '/' })

  return app
}
