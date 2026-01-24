export type Provider = 'telegram' | 'whatsapp' | 'email'

export interface MessageUser {
  id: string
  name: string
  username?: string
}

export interface MessageChat {
  id: string
  type: 'private' | 'group'
  title?: string
}

export interface IncomingMessage {
  provider: Provider
  messageId: string
  user: MessageUser
  chat: MessageChat
  text: string
  raw: unknown
}

export interface OutgoingMessage {
  provider: Provider
  chatId: string
  text: string
}
