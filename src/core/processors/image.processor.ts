import { MessageContent, ProcessedContent } from '../message.types.js'
import { downloadFileAsBase64 } from '../../modules/telegram/telegram.api.js'

/**
 * Process image content by downloading and encoding to base64
 */
export async function processImage(content: MessageContent): Promise<ProcessedContent> {
  if (content.type !== 'image' || !content.fileId) {
    throw new Error('Invalid image content: missing fileId')
  }

  // Download and encode the image
  const base64 = await downloadFileAsBase64(content.fileId)

  return {
    type: 'image',
    base64,
    mimeType: content.mimeType || 'image/jpeg'
  }
}
