import Fastify from 'fastify'
import cors from '@fastify/cors'

export async function buildApp() {
  const app = Fastify({
    logger: true
  })

  await app.register(cors)

  app.get('/', async () => {
    return { status: 'ok' }
  })

  return app
}
