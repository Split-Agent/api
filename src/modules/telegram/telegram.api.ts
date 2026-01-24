const TELEGRAM_API_BASE = 'https://api.telegram.org'

interface TelegramFile {
  file_id: string
  file_unique_id: string
  file_size?: number
  file_path?: string
}

interface GetFileResponse {
  ok: boolean
  result: TelegramFile
}

interface TelegramMessage {
  message_id: number
  chat: { id: number }
  text?: string
}

interface SendMessageResponse {
  ok: boolean
  result: TelegramMessage
}

export interface InlineKeyboardButton {
  text: string
  callback_data: string
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][]
}

function getBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) {
    throw new Error('TELEGRAM_BOT_TOKEN environment variable is not set')
  }
  return token
}

/**
 * Get file metadata from Telegram API
 */
export async function getFile(fileId: string): Promise<TelegramFile> {
  const token = getBotToken()
  const url = `${TELEGRAM_API_BASE}/bot${token}/getFile?file_id=${fileId}`

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Failed to get file info: ${response.statusText}`)
  }

  const data = (await response.json()) as GetFileResponse
  if (!data.ok || !data.result.file_path) {
    throw new Error('Failed to get file path from Telegram')
  }

  return data.result
}

/**
 * Download file content from Telegram as Buffer
 */
export async function downloadFile(fileId: string): Promise<Buffer> {
  const token = getBotToken()
  const file = await getFile(fileId)

  const downloadUrl = `${TELEGRAM_API_BASE}/file/bot${token}/${file.file_path}`

  const response = await fetch(downloadUrl)
  if (!response.ok) {
    throw new Error(`Failed to download file: ${response.statusText}`)
  }

  const arrayBuffer = await response.arrayBuffer()
  return Buffer.from(arrayBuffer)
}

/**
 * Download file and convert to base64
 */
export async function downloadFileAsBase64(fileId: string): Promise<string> {
  const buffer = await downloadFile(fileId)
  return buffer.toString('base64')
}

/**
 * Send a text message to a Telegram chat
 * Returns the message ID for later editing
 */
export async function sendMessage(chatId: string, text: string): Promise<number> {
  const token = getBotToken()
  const url = `${TELEGRAM_API_BASE}/bot${token}/sendMessage`

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text })
  })

  const data = (await response.json()) as SendMessageResponse
  return data.result?.message_id ?? 0
}

/**
 * Send a message with inline keyboard buttons
 * Returns the message ID for later editing
 */
export async function sendMessageWithButtons(
  chatId: string,
  text: string,
  buttons: InlineKeyboardButton[][]
): Promise<number> {
  const token = getBotToken()
  const url = `${TELEGRAM_API_BASE}/bot${token}/sendMessage`

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      reply_markup: { inline_keyboard: buttons }
    })
  })

  const data = (await response.json()) as SendMessageResponse
  return data.result?.message_id ?? 0
}

/**
 * Answer a callback query (acknowledge button press)
 */
export async function answerCallbackQuery(
  callbackQueryId: string,
  text?: string
): Promise<void> {
  const token = getBotToken()
  const url = `${TELEGRAM_API_BASE}/bot${token}/answerCallbackQuery`

  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      callback_query_id: callbackQueryId,
      text
    })
  })
}

/**
 * Edit a message's text (removes inline keyboard by default)
 */
export async function editMessageText(
  chatId: string,
  messageId: number,
  text: string
): Promise<void> {
  const token = getBotToken()
  const url = `${TELEGRAM_API_BASE}/bot${token}/editMessageText`

  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      message_id: messageId,
      text
    })
  })
}

/**
 * Edit a message's text with new inline keyboard buttons
 */
export async function editMessageWithButtons(
  chatId: string,
  messageId: number,
  text: string,
  buttons: InlineKeyboardButton[][]
): Promise<void> {
  const token = getBotToken()
  const url = `${TELEGRAM_API_BASE}/bot${token}/editMessageText`

  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      message_id: messageId,
      text,
      reply_markup: { inline_keyboard: buttons }
    })
  })
}
