import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { createStructuredLLM } from './agent.config.js'
import { AgentResponse, AgentResponseSchema, createErrorResponse } from './schema.types.js'
import { sessionStore } from '../memory/session.store.js'
import { ProcessedMessage, ProcessedContent } from '../message.types.js'

const SYSTEM_PROMPT = `You are a helpful assistant that extracts expense/transaction data from user messages.
Your task is to analyze the user's input (which may include text, transcribed audio, or image descriptions) and extract relevant information.

Response rules:
- Set error=false when you can extract the expense data, and fill in the fields (item_description, amount, currency, category)
- Set error=true when information is missing, and use the message field to ask the user for what's needed
- The message field should always contain a user-friendly response
- For amounts, extract the numeric value (e.g., "20 dollars" → amount: 20, currency: "USD")
- Set fields to null when the information is not available or when error=true`

/**
 * Build message content for the LLM from processed content
 */
function buildMessageContent(content: ProcessedContent[]): Array<{ type: 'text' | 'image_url'; text?: string; image_url?: { url: string } }> {
  const parts: Array<{ type: 'text' | 'image_url'; text?: string; image_url?: { url: string } }> = []

  for (const item of content) {
    if (item.type === 'text' && item.text) {
      parts.push({
        type: 'text',
        text: item.text
      })
    } else if (item.type === 'image' && item.base64) {
      parts.push({
        type: 'image_url',
        image_url: {
          url: `data:${item.mimeType || 'image/jpeg'};base64,${item.base64}`
        }
      })
    }
  }

  return parts
}

/**
 * Build a text summary of the content for conversation history
 */
function buildTextSummary(content: ProcessedContent[]): string {
  const parts: string[] = []

  for (const item of content) {
    if (item.type === 'text' && item.text) {
      parts.push(item.text)
    } else if (item.type === 'image') {
      parts.push('[Image attached]')
    }
  }

  return parts.join('\n')
}

class AgentService {
  // Lazy-initialized structured LLM (created on first use to ensure env vars are loaded)
  private _structuredLLM: ReturnType<typeof createStructuredLLM<typeof AgentResponseSchema>> | null = null

  private get structuredLLM() {
    if (!this._structuredLLM) {
      this._structuredLLM = createStructuredLLM(AgentResponseSchema)
    }
    return this._structuredLLM
  }

  /**
   * Process a message and return a structured response
   * Uses LangChain's withStructuredOutput for guaranteed schema compliance
   */
  async process(message: ProcessedMessage): Promise<AgentResponse> {
    const chatId = message.chat.id

    try {
      // Get conversation history
      const history = sessionStore.getHistory(chatId)
      console.log('History:', history)

      // Build the message content
      const messageContent = buildMessageContent(message.content)
      console.log('Message content:', messageContent)

      if (messageContent.length === 0) {
        return createErrorResponse(
          'No processable content in message',
          'I couldn\'t find any content to process. Please send text, an image, or a voice message.'
        )
      }

      // Create the human message with multimodal content
      const humanMessage = new HumanMessage({
        content: messageContent
      })

      // Build messages array with history
      const messages = [
        new SystemMessage(SYSTEM_PROMPT),
        ...history,
        humanMessage
      ]

      // Call the structured LLM - response is automatically validated against schema
      console.log('Invoking structured LLM...')
      const rawResponse = await this.structuredLLM.invoke(messages)
      console.log('Raw response:', rawResponse)
      
      // Parse through Zod to ensure type safety (withStructuredOutput already validates,
      // but this gives us the proper TypeScript type)
      const structuredResponse = AgentResponseSchema.parse(rawResponse)

      // Update conversation history with a summary
      const textSummary = buildTextSummary(message.content)
      sessionStore.addHumanMessage(chatId, textSummary)
      sessionStore.addAIMessage(chatId, JSON.stringify(structuredResponse))

      return structuredResponse
    } catch (error) {
      console.error('Agent processing error:', error)
      return createErrorResponse(
        `Processing error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        'I encountered an error while processing your request. Please try again.'
      )
    }
  }
}

// Export singleton instance
export const agentService = new AgentService()
