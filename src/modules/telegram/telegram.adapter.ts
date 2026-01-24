import { IncomingMessage } from '../../core/message.types.js'
import { registerAdapter } from '../../core/adapters.js'

interface TelegramUpdate {
  update_id: number
  message?: {
    message_id: number
    from: {
      id: number
      is_bot: boolean
      first_name: string
      last_name?: string
      username?: string
    }
    chat: {
      id: number
      type: 'private' | 'group' | 'supergroup' | 'channel'
      title?: string
      first_name?: string
      last_name?: string
      username?: string
    }
    date: number
    text?: string
  }
}

function parse(payload: unknown): IncomingMessage | null {
  const update = payload as TelegramUpdate
  if (!update.message?.text) return null

  const { message } = update

  return {
    provider: 'telegram',
    messageId: String(message.message_id),
    user: {
      id: String(message.from.id),
      name: [message.from.first_name, message.from.last_name].filter(Boolean).join(' '),
      username: message.from.username
    },
    chat: {
      id: String(message.chat.id),
      type: message.chat.type === 'private' ? 'private' : 'group',
      title: message.chat.title
    },
    text: message.text,
    raw: update
  }
}

registerAdapter('telegram', parse)
