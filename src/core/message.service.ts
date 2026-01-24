import { IncomingMessage, OutgoingMessage } from './message.types.js'

export class MessageService {
  async handle(message: IncomingMessage): Promise<OutgoingMessage | null> {
    console.log(`[${message.provider}] Message from ${message.user.name}: ${message.text}`)

    // TODO: Process commands and business logic here

    return {
      provider: message.provider,
      chatId: message.chat.id,
      text: `Received: ${message.text}`
    }
  }
}

export const messageService = new MessageService()
