import Fastify from 'fastify'
import cors from '@fastify/cors'
import swagger from '@fastify/swagger'
import { healthRoutes } from './modules/health/health.routes.js'
import { webhookRoutes } from './modules/webhook/webhook.routes.js'
import { authRoutes } from './modules/auth/auth.routes.js'
import { userRoutes } from './modules/user/user.routes.js'
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js'
import { groupRoutes } from './modules/group/group.routes.js'
import { expenseRoutes } from './modules/expense/expense.routes.js'
import { settlementRoutes } from './modules/settlement/settlement.routes.js'

// Register adapters
import './modules/telegram/telegram.adapter.js'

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
  await app.register(webhookRoutes, { prefix: '/webhook' })
  await app.register(authRoutes, { prefix: '/auth' })
  await app.register(userRoutes, { prefix: '/users' })
  await app.register(dashboardRoutes, { prefix: '/dashboard' })
  await app.register(groupRoutes, { prefix: '/groups' })
  await app.register(expenseRoutes, { prefix: '/expenses' })
  await app.register(settlementRoutes, { prefix: '/settlements' })

  return app
}
