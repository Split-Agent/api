import { FastifyRequest, FastifyReply } from 'fastify'
import { Provider } from '../../core/message.types.js'
import { parseMessage } from '../../core/adapters.js'
import { messageService } from '../../core/message.service.js'

interface WebhookParams {
  provider: Provider
}

export class WebhookController {
  async handle(request: FastifyRequest<{ Params: WebhookParams; Body: unknown }>, reply: FastifyReply) {
    const { provider } = request.params
    const payload = request.body

    const message = parseMessage(provider, payload)

    if (!message) {
      request.log.warn({ provider }, 'No adapter or invalid payload')
      return { ok: true }
    }

    request.log.info({ provider, message }, 'Incoming message')

    const response = await messageService.handle(message)

    if (response) {
      request.log.info({ response }, 'Response to send')
    }

    return { ok: true }
  }
}
