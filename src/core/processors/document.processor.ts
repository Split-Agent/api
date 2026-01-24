import { PDFParse } from 'pdf-parse'
import { MessageContent, ProcessedContent } from '../message.types.js'
import { downloadFile } from '../../modules/telegram/telegram.api.js'

/**
 * Process document content by extracting text (supports PDF)
 */
export async function processDocument(content: MessageContent): Promise<ProcessedContent> {
  if (content.type !== 'document' || !content.fileId) {
    throw new Error('Invalid document content: missing fileId')
  }

  // Download the document
  const buffer = await downloadFile(content.fileId)

  // Extract text based on mime type
  let extractedText: string

  if (content.mimeType === 'application/pdf') {
    // Convert Buffer to Uint8Array for pdf-parse
    const uint8Array = new Uint8Array(buffer)
    const pdfParser = new PDFParse({ data: uint8Array })
    const textResult = await pdfParser.getText()
    extractedText = textResult.text
    await pdfParser.destroy()
  } else if (content.mimeType?.startsWith('text/')) {
    // Plain text files
    extractedText = buffer.toString('utf-8')
  } else {
    // For unsupported types, return a placeholder
    extractedText = `[Document: ${content.fileName || 'unknown'} (${content.mimeType || 'unknown type'})]`
  }

  return {
    type: 'text',
    text: extractedText
  }
}
