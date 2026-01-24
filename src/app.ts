import Fastify from 'fastify'
import cors from '@fastify/cors'
import { healthRoutes } from './modules/health/health.routes.js'

export async function buildApp() {
  process.env.TZ = 'America/Sao_Paulo';
  process.env.LAST_DEPLOY = new Date().toISOString();

  const app = Fastify({
    logger: true
  })

  await app.register(cors)

  await app.register(healthRoutes, { prefix: '/' })

  return app
}
