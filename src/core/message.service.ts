import { IncomingMessage, OutgoingMessage } from './message.types.js'
import { processMessage } from './processors/index.js'
import { agentService } from './agent/agent.service.js'
import { isErrorResponse } from './agent/schema.types.js'

export class MessageService {
  async handle(message: IncomingMessage): Promise<OutgoingMessage | null> {
    const contentTypes = message.content.map(c => c.type).join(', ')
    console.log(`[${message.provider}] Message from ${message.user.name} with content: ${contentTypes}`)

    try {
      // Step 1: Process the message content (download files, transcribe audio, extract PDF text)
      console.log('Processing message content...')
      const processedMessage = await processMessage(message)

      // Step 2: Send to agent for LLM processing
      console.log('Sending to agent for processing...')
      const agentResponse = await agentService.process(processedMessage)

      // Step 3: Format the response
      let responseText: string

      if (isErrorResponse(agentResponse)) {
        // If the agent needs more information, send the request message
        responseText = agentResponse.message_to_request_missing_context
      } else {
        // Success - return the structured data as formatted JSON
        responseText = JSON.stringify(agentResponse, null, 2)
      }

      return {
        provider: message.provider,
        chatId: message.chat.id,
        text: responseText
      }
    } catch (error) {
      console.error('Error processing message:', error)

      return {
        provider: message.provider,
        chatId: message.chat.id,
        text: 'Sorry, I encountered an error processing your message. Please try again.'
      }
    }
  }
}

export const messageService = new MessageService()
