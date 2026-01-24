import { IncomingMessage, OutgoingMessage } from './message.types.js'
import { processMessage } from './processors/index.js'
import { agentService } from './agent/agent.service.js'
import { AgentResponse, isErrorResponse } from './agent/schema.types.js'
import { userRepository } from '../modules/user/user.repository.js'
import { groupRepository } from '../modules/group/group.repository.js'
import { SaveMessageUseCase } from '../modules/message/use-cases/save-message/save-message.use-case.js'
import { pendingTransactionStore } from './memory/pending-transaction.store.js'

const saveMessage = new SaveMessageUseCase()

/**
 * Format a parsed transaction for user confirmation
 */
function formatTransactionForConfirmation(transaction: AgentResponse): string {
  const lines = ['📝 *Transaction parsed:*', '']
  
  if (transaction.item_description) {
    lines.push(`• Item: ${transaction.item_description}`)
  }
  if (transaction.amount !== null && transaction.currency) {
    lines.push(`• Amount: ${transaction.amount} ${transaction.currency}`)
  } else if (transaction.amount !== null) {
    lines.push(`• Amount: ${transaction.amount}`)
  }
  if (transaction.category) {
    lines.push(`• Category: ${transaction.category}`)
  }
  
  lines.push('', 'Please confirm or cancel this transaction.')
  
  return lines.join('\n')
}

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
      if (isErrorResponse(agentResponse)) {
        // If the agent needs more information, send the request message
        return {
          provider: message.provider,
          chatId: message.chat.id,
          text: agentResponse.message
        }
      }

      // Success - store pending transaction and ask for confirmation
      const pendingId = pendingTransactionStore.add({
        chatId: message.chat.id,
        messageId: 0, // Will be set after sending
        userId,
        groupId,
        provider: message.provider,
        providerUserId: message.user.id,
        providerGroupId: message.chat.type === 'group' ? message.chat.id : undefined,
        transaction: agentResponse
      })

      const confirmationText = formatTransactionForConfirmation(agentResponse)

      return {
        provider: message.provider,
        chatId: message.chat.id,
        text: confirmationText,
        buttons: [[
          { text: '✅ Confirm', callbackData: `confirm:${pendingId}` },
          { text: '❌ Cancel', callbackData: `cancel:${pendingId}` }
        ]]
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
