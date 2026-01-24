import { IncomingMessage, OutgoingMessage } from './message.types.js'
import { processMessage } from './processors/index.js'
import { agentService } from './agent/agent.service.js'
import { isErrorResponse } from './agent/schema.types.js'
import { userRepository } from '../modules/user/user.repository.js'
import { groupRepository } from '../modules/group/group.repository.js'
import { SaveMessageUseCase } from '../modules/message/use-cases/save-message/save-message.use-case.js'

const saveMessage = new SaveMessageUseCase()

export class MessageService {
  async handle(message: IncomingMessage): Promise<OutgoingMessage | null> {
    const contentTypes = message.content.map(c => c.type).join(', ')
    console.log(`[${message.provider}] Message from ${message.user.name} with content: ${contentTypes}`)

    // Create user if not exists
    let userId: string | undefined
    let groupId: string | undefined

    try {
      const user = await userRepository.findOrCreate({
        provider: message.provider,
        provider_id: message.user.id,
        name: message.user.name,
        username: message.user.username
      })
      userId = user.id
      console.log(`[${message.provider}] User resolved: ${user.id}`)

      // Create group if not exists (only for group chats)
      if (message.chat.type === 'group') {
        const group = await groupRepository.findOrCreate({
          provider: message.provider,
          provider_id: message.chat.id,
          title: message.chat.title
        })
        groupId = group.id
        console.log(`[${message.provider}] Group resolved: ${group.id}`)

        // Add user as member of the group
        await groupRepository.addMember(group.id, user.id)
      }
    } catch (error) {
      console.error('Error creating user/group:', error)
    }

    try {
      // Step 1: Process the message content (download files, transcribe audio, extract PDF text)
      console.log('Processing message content...')
      const processedMessage = await processMessage(message)

      // Save message to database
      const textContent = processedMessage.content
        .filter(c => c.type === 'text')
        .map(c => c.text)
        .join(' ')

      try {
        await saveMessage.execute({
          provider: message.provider,
          provider_user_id: message.user.id,
          provider_group_id: message.chat.type === 'group' ? message.chat.id : undefined,
          user_id: userId,
          group_id: groupId,
          content: textContent || '[non-text content]',
          type: processedMessage.content[0]?.type || 'text'
        })
        console.log(`[${message.provider}] Message saved to database`)
      } catch (error) {
        console.error('Error saving message:', error)
      }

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
