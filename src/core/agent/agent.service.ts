import { HumanMessage, SystemMessage } from '@langchain/core/messages'
import { createStructuredLLM } from './agent.config.js'
import { AgentResponse, AgentResponseSchema, createErrorResponse } from './schema.types.js'
import { sessionStore } from '../memory/session.store.js'
import { ProcessedMessage, ProcessedContent } from '../message.types.js'

const SYSTEM_PROMPT = `You are a helpful assistant that extracts structured data from user messages.
Your task is to analyze the user's input (which may include text, transcribed audio, or image descriptions) and extract relevant information.

Respond based on these rules:
- If you have enough information to extract the required data, return a success response with error=false and the extracted data
- If you don't have enough information, return an error response with error=true, a description of what's missing, and a friendly message asking the user for the missing information

Your response will be automatically validated against the schema, so ensure all required fields are present.`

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
  // Create structured LLM that guarantees schema compliance
  private structuredLLM = createStructuredLLM(AgentResponseSchema)

  /**
   * Process a message and return a structured response
   * Uses LangChain's withStructuredOutput for guaranteed schema compliance
   */
  async process(message: ProcessedMessage): Promise<AgentResponse> {
    const chatId = message.chat.id

    try {
      // Get conversation history
      const history = sessionStore.getHistory(chatId)

      // Build the message content
      const messageContent = buildMessageContent(message.content)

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
      const rawResponse = await this.structuredLLM.invoke(messages)
      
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
