const TELEGRAM_TOKEN = process.env.TELEGRAM_BOT_TOKEN

interface TelegramUpdate {
  update_id: number
  message?: unknown
}

type UpdateHandler = (update: unknown) => Promise<void>

export class TelegramPollingService {
  private offset = 0
  private isRunning = false
  private handler: UpdateHandler | null = null

  onUpdate(handler: UpdateHandler) {
    this.handler = handler
  }

  async start() {
    if (this.isRunning) return
    this.isRunning = true

    console.log('[Telegram] Polling started...')

    while (this.isRunning) {
      try {
        const updates = await this.getUpdates()

        for (const update of updates) {
          this.offset = update.update_id + 1

          if (this.handler) {
            await this.handler(update)
          }
        }
      } catch (error) {
        console.error('[Telegram] Polling error:', error)
        await this.sleep(5000)
      }
    }
  }

  stop() {
    this.isRunning = false
    console.log('[Telegram] Polling stopped')
  }

  private async getUpdates(): Promise<TelegramUpdate[]> {
    const url = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/getUpdates?offset=${this.offset}&timeout=30`
    const response = await fetch(url)
    const data = await response.json() as { ok: boolean; result: TelegramUpdate[] }

    if (!data.ok) {
      throw new Error('Failed to get updates')
    }

    return data.result
  }

  private sleep(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms))
  }
}

export const telegramPolling = new TelegramPollingService()
