export type Provider = 'telegram' | 'whatsapp' | 'email'

export type ContentType = 'text' | 'audio' | 'image' | 'document'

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

export interface MessageContent {
  type: ContentType
  text?: string           // For text messages or transcribed audio
  mimeType?: string       // For files: 'image/jpeg', 'application/pdf', etc.
  fileId?: string         // Telegram file_id for downloading
  base64?: string         // Processed content for LLM (images)
  fileName?: string       // Original filename for documents
  duration?: number       // Duration in seconds for audio
}

export interface IncomingMessage {
  provider: Provider
  messageId: string
  user: MessageUser
  chat: MessageChat
  content: MessageContent[]  // Support multiple attachments
  raw: unknown
}

export interface ProcessedMessage {
  provider: Provider
  messageId: string
  user: MessageUser
  chat: MessageChat
  content: ProcessedContent[]
  raw: unknown
}

export interface ProcessedContent {
  type: ContentType
  text?: string           // Text content or transcription
  base64?: string         // Base64 encoded image for vision
  mimeType?: string       // MIME type for images
}

export interface OutgoingMessageButton {
  text: string
  callbackData: string
}

export interface OutgoingMessage {
  provider: Provider
  chatId: string
  text: string
  buttons?: OutgoingMessageButton[][]  // 2D array for inline keyboard rows
}
