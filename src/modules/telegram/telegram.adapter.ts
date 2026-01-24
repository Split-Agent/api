import { IncomingMessage, MessageContent } from '../../core/message.types.js';
import { registerAdapter } from '../../core/adapters.js';

// Callback query types for button presses
export interface CallbackQuery {
  id: string;
  chatId: string;
  messageId: number;
  userId: string;
  userName: string;
  username?: string;
  data: string;
}

interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
}

interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: {
    message_id: number;
    chat: {
      id: number;
    };
  };
  data?: string;
}

interface TelegramPhotoSize {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  file_size?: number;
}

interface TelegramVoice {
  file_id: string;
  file_unique_id: string;
  duration: number;
  mime_type?: string;
  file_size?: number;
}

interface TelegramAudio {
  file_id: string;
  file_unique_id: string;
  duration: number;
  performer?: string;
  title?: string;
  mime_type?: string;
  file_size?: number;
}

interface TelegramDocument {
  file_id: string;
  file_unique_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from: TelegramUser;
    chat: {
      id: number;
      type: 'private' | 'group' | 'supergroup' | 'channel';
      title?: string;
      first_name?: string;
      last_name?: string;
      username?: string;
    };
    date: number;
    text?: string;
    caption?: string;
    voice?: TelegramVoice;
    audio?: TelegramAudio;
    photo?: TelegramPhotoSize[];
    document?: TelegramDocument;
    new_chat_members?: TelegramUser[];
    left_chat_member?: TelegramUser;
  };
  callback_query?: TelegramCallbackQuery;
}

function parseContent(
  message: NonNullable<TelegramUpdate['message']>,
): MessageContent[] {
  const content: MessageContent[] = [];

  // Text message
  if (message.text) {
    content.push({
      type: 'text',
      text: message.text,
    });
  }

  // Caption for media messages
  if (message.caption && !message.text) {
    content.push({
      type: 'text',
      text: message.caption,
    });
  }

  // Voice message (audio recorded in Telegram)
  if (message.voice) {
    content.push({
      type: 'audio',
      fileId: message.voice.file_id,
      mimeType: message.voice.mime_type || 'audio/ogg',
      duration: message.voice.duration,
    });
  }

  // Audio file (music, etc.)
  if (message.audio) {
    content.push({
      type: 'audio',
      fileId: message.audio.file_id,
      mimeType: message.audio.mime_type || 'audio/mpeg',
      duration: message.audio.duration,
    });
  }

  // Photo - get the largest size
  if (message.photo && message.photo.length > 0) {
    const largestPhoto = message.photo.reduce((prev, curr) =>
      curr.width * curr.height > prev.width * prev.height ? curr : prev,
    );
    content.push({
      type: 'image',
      fileId: largestPhoto.file_id,
      mimeType: 'image/jpeg', // Telegram photos are always JPEG
    });
  }

  // Document (PDF, etc.)
  if (message.document) {
    const isImage = message.document.mime_type?.startsWith('image/');
    content.push({
      type: isImage ? 'image' : 'document',
      fileId: message.document.file_id,
      mimeType: message.document.mime_type,
      fileName: message.document.file_name,
    });
  }

  return content;
}

function parse(payload: unknown): IncomingMessage | null {
  const update = payload as TelegramUpdate;
  if (!update.message) return null;

  const { message } = update;
  const content = parseContent(message);

  const isSystemEvent =
    (message.new_chat_members && message.new_chat_members.length > 0) ||
    !!message.left_chat_member;

  // Must have at least some content or be a system event
  if (content.length === 0 && !isSystemEvent) return null;

  return {
    provider: 'telegram',
    messageId: String(message.message_id),
    user: {
      id: String(message.from.id),
      name: [message.from.first_name, message.from.last_name]
        .filter(Boolean)
        .join(' '),
      username: message.from.username,
    },
    chat: {
      id: String(message.chat.id),
      type: message.chat.type === 'private' ? 'private' : 'group',
      title: message.chat.title,
    },
    content,
    raw: update,
  };
}

registerAdapter('telegram', parse);

/**
 * Parse a callback query from a Telegram update
 */
export function parseCallbackQuery(payload: unknown): CallbackQuery | null {
  const update = payload as TelegramUpdate;
  if (!update.callback_query) return null;

  const { callback_query } = update;
  if (!callback_query.message || !callback_query.data) return null;

  return {
    id: callback_query.id,
    chatId: String(callback_query.message.chat.id),
    messageId: callback_query.message.message_id,
    userId: String(callback_query.from.id),
    userName: [callback_query.from.first_name, callback_query.from.last_name]
      .filter(Boolean)
      .join(' '),
    username: callback_query.from.username,
    data: callback_query.data,
  };
}
