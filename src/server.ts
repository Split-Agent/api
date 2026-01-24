import 'dotenv/config'
import { buildApp } from './app.js'
import { telegramPolling } from './services/telegram-polling.service.js'
import { parseMessage } from './core/adapters.js'
import { messageService } from './core/message.service.js'
import { sendMessage } from './modules/telegram/telegram.api.js'

const start = async () => {
  const app = await buildApp()

  // Start Telegram polling
  telegramPolling.onUpdate(async (update) => {
    try {
      const message = parseMessage('telegram', update)
      if (!message) return

      const response = await messageService.handle(message)
      if (response) {
        await sendMessage(response.chatId, response.text)
      }
    } catch (error) {
      console.error('[Telegram] Error processing update:', error)
    }
  })

  telegramPolling.start()

  try {
    await app.listen({ port: 3000, host: '0.0.0.0' })
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }
}

start()
