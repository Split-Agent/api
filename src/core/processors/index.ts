import { IncomingMessage, ProcessedMessage, ProcessedContent, MessageContent } from '../message.types.js'
import { processAudio } from './audio.processor.js'
import { processImage } from './image.processor.js'
import { processDocument } from './document.processor.js'

/**
 * Process a single content item based on its type
 */
async function processContentItem(content: MessageContent): Promise<ProcessedContent> {
  switch (content.type) {
    case 'text':
      return {
        type: 'text',
        text: content.text
      }

    case 'audio':
      return processAudio(content)

    case 'image':
      return processImage(content)

    case 'document':
      return processDocument(content)

    default:
      throw new Error(`Unknown content type: ${(content as MessageContent).type}`)
  }
}

/**
 * Process all content in an incoming message
 * Downloads files, transcribes audio, extracts text from PDFs, etc.
 */
export async function processMessage(message: IncomingMessage): Promise<ProcessedMessage> {
  const processedContent: ProcessedContent[] = []

  for (const content of message.content) {
    try {
      const processed = await processContentItem(content)
      processedContent.push(processed)
    } catch (error) {
      console.error(`Failed to process content of type ${content.type}:`, error)
      // Add an error placeholder so we don't lose the content entirely
      processedContent.push({
        type: 'text',
        text: `[Failed to process ${content.type}: ${error instanceof Error ? error.message : 'Unknown error'}]`
      })
    }
  }

  return {
    provider: message.provider,
    messageId: message.messageId,
    user: message.user,
    chat: message.chat,
    content: processedContent,
    raw: message.raw
  }
}

export { processAudio } from './audio.processor.js'
export { processImage } from './image.processor.js'
export { processDocument } from './document.processor.js'
