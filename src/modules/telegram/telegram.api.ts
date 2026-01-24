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
 */
export async function sendMessage(chatId: string, text: string): Promise<void> {
  const token = getBotToken()
  const url = `${TELEGRAM_API_BASE}/bot${token}/sendMessage`

  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text })
  })
}
