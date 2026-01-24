const TELEGRAM_API_BASE = 'https://api.telegram.org';

interface TelegramFile {
  file_id: string;
  file_unique_id: string;
  file_size?: number;
  file_path?: string;
}

interface GetFileResponse {
  ok: boolean;
  result: TelegramFile;
}

interface TelegramMessage {
  message_id: number;
  chat: { id: number };
  text?: string;
}

interface SendMessageResponse {
  ok: boolean;
  result: TelegramMessage;
}

interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
}

interface ChatMember {
  user: TelegramUser;
  status: string;
}

interface GetMeResponse {
  ok: boolean;
  result: TelegramUser;
}

interface GetChatAdministratorsResponse {
  ok: boolean;
  result: ChatMember[];
}

interface GetChatMemberCountResponse {
  ok: boolean;
  result: number;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

function getBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error('TELEGRAM_BOT_TOKEN environment variable is not set');
  }
  return token;
}

/**
 * Get file metadata from Telegram API
 */
export async function getFile(fileId: string): Promise<TelegramFile> {
  const token = getBotToken();
  const url = `${TELEGRAM_API_BASE}/bot${token}/getFile?file_id=${fileId}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to get file info: ${response.statusText}`);
  }

  const data = (await response.json()) as GetFileResponse;
  if (!data.ok || !data.result.file_path) {
    throw new Error('Failed to get file path from Telegram');
  }

  return data.result;
}

/**
 * Download file content from Telegram as Buffer
 */
export async function downloadFile(fileId: string): Promise<Buffer> {
  const token = getBotToken();
  const file = await getFile(fileId);

  const downloadUrl = `${TELEGRAM_API_BASE}/file/bot${token}/${file.file_path}`;

  const response = await fetch(downloadUrl);
  if (!response.ok) {
    throw new Error(`Failed to download file: ${response.statusText}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Download file and convert to base64
 */
export async function downloadFileAsBase64(fileId: string): Promise<string> {
  const buffer = await downloadFile(fileId);
  return buffer.toString('base64');
}

/**
 * Send a text message to a Telegram chat
 * Returns the message ID for later editing
 */
export async function sendMessage(
  chatId: string,
  text: string,
): Promise<number> {
  const token = getBotToken();
  const url = `${TELEGRAM_API_BASE}/bot${token}/sendMessage`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' }),
  });

  const data = (await response.json()) as SendMessageResponse;
  return data.result?.message_id ?? 0;
}

/**
 * Send a message with inline keyboard buttons
 * Returns the message ID for later editing
 */
export async function sendMessageWithButtons(
  chatId: string,
  text: string,
  buttons: InlineKeyboardButton[][],
): Promise<number> {
  const token = getBotToken();
  const url = `${TELEGRAM_API_BASE}/bot${token}/sendMessage`;

  const body = {
    chat_id: chatId,
    text,
    parse_mode: 'Markdown',
    reply_markup: { inline_keyboard: buttons },
  };

  console.log(
    '[Telegram API] Sending message with buttons:',
    JSON.stringify(body, null, 2),
  );

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = (await response.json()) as SendMessageResponse & {
    ok: boolean;
    description?: string;
  };

  if (!data.ok) {
    console.error(
      '[Telegram API] Failed to send message with buttons:',
      data.description,
    );
    throw new Error(`Telegram API error: ${data.description}`);
  }

  console.log(
    '[Telegram API] Message sent successfully, ID:',
    data.result?.message_id,
  );
  return data.result?.message_id ?? 0;
}

/**
 * Answer a callback query (acknowledge button press)
 */
export async function answerCallbackQuery(
  callbackQueryId: string,
  text?: string,
): Promise<void> {
  const token = getBotToken();
  const url = `${TELEGRAM_API_BASE}/bot${token}/answerCallbackQuery`;

  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      callback_query_id: callbackQueryId,
      text,
    }),
  });
}

/**
 * Edit a message's text (removes inline keyboard by default)
 */
export async function editMessageText(
  chatId: string,
  messageId: number,
  text: string,
): Promise<void> {
  const token = getBotToken();
  const url = `${TELEGRAM_API_BASE}/bot${token}/editMessageText`;

  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'Markdown',
    }),
  });
}

/**
 * Get bot information
 */
export async function getMe(): Promise<TelegramUser> {
  const token = getBotToken();
  const url = `${TELEGRAM_API_BASE}/bot${token}/getMe`;

  const response = await fetch(url);
  const data = (await response.json()) as GetMeResponse;
  return data.result;
}

/**
 * Get administrators of a chat
 */
export async function getChatAdministrators(
  chatId: string,
): Promise<ChatMember[]> {
  const token = getBotToken();
  const url = `${TELEGRAM_API_BASE}/bot${token}/getChatAdministrators?chat_id=${chatId}`;

  const response = await fetch(url);
  const data = (await response.json()) as GetChatAdministratorsResponse;

  if (!data.ok) {
    console.error('[Telegram API] Failed to get chat administrators:', data);
    return [];
  }

  return data.result;
}

/**
 * Get the number of members in a chat
 */
export async function getChatMemberCount(chatId: string): Promise<number> {
  const token = getBotToken();
  const url = `${TELEGRAM_API_BASE}/bot${token}/getChatMemberCount?chat_id=${chatId}`;

  const response = await fetch(url);
  const data = (await response.json()) as GetChatMemberCountResponse;

  if (!data.ok) {
    console.error('[Telegram API] Failed to get chat member count:', data);
    return 0;
  }

  return data.result;
}

/**
 * Edit a message's text with new inline keyboard buttons
 */
export async function editMessageWithButtons(
  chatId: string,
  messageId: number,
  text: string,
  buttons: InlineKeyboardButton[][],
): Promise<void> {
  const token = getBotToken();
  const url = `${TELEGRAM_API_BASE}/bot${token}/editMessageText`;

  const body = {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'Markdown',
    reply_markup: { inline_keyboard: buttons },
  };

  console.log(
    '[Telegram API] Editing message with buttons:',
    JSON.stringify(body, null, 2),
  );

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = (await response.json()) as SendMessageResponse & {
    ok: boolean;
    description?: string;
  };

  if (!data.ok) {
    console.error(
      '[Telegram API] Failed to edit message with buttons:',
      data.description,
    );
    throw new Error(`Telegram API error: ${data.description}`);
  }

  console.log('[Telegram API] Message edited successfully');
}

/**
 * Send a photo to a Telegram chat
 */
export async function sendPhoto(
  chatId: string,
  photo: Buffer,
  caption?: string,
): Promise<number> {
  const token = getBotToken();
  const url = `${TELEGRAM_API_BASE}/bot${token}/sendPhoto`;

  const formData = new FormData();
  formData.append('chat_id', chatId);

  // Append photo as a Blob-like object
  const blob = new Blob([new Uint8Array(photo)], { type: 'image/png' });
  formData.append('photo', blob, 'qrcode.png');

  if (caption) {
    formData.append('caption', caption);
    formData.append('parse_mode', 'Markdown');
  }

  const response = await fetch(url, {
    method: 'POST',
    body: formData,
  });

  const data = (await response.json()) as SendMessageResponse & {
    ok: boolean;
    description?: string;
  };

  if (!data.ok) {
    console.error('[Telegram API] Failed to send photo:', data.description);
    throw new Error(`Telegram API error: ${data.description}`);
  }

  return data.result?.message_id ?? 0;
}
