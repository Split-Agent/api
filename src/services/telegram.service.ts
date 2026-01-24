const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN

export async function getFileUrl(fileId: string): Promise<string> {
  const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/getFile?file_id=${fileId}`)
  const data = await response.json() as { ok: boolean; result: { file_path: string } }

  if (!data.ok) {
    throw new Error('Failed to get file from Telegram')
  }

  return `https://api.telegram.org/file/bot${TELEGRAM_TOKEN}/${data.result.file_path}`
}

export async function downloadFile(fileId: string): Promise<Buffer> {
  const url = await getFileUrl(fileId)
  const response = await fetch(url)
  const arrayBuffer = await response.arrayBuffer()
  return Buffer.from(arrayBuffer)
}

export async function sendMessage(chatId: string, text: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text })
  })
}
