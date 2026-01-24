import { IncomingMessage, OutgoingMessage } from './message.types.js'
import { processMessage } from './processors/index.js'
import { agentService } from './agent/agent.service.js'
import { AgentResponse, isErrorResponse, isPaymentIntent } from './agent/schema.types.js'
import { userRepository } from '../modules/user/user.repository.js'
import { groupRepository } from '../modules/group/group.repository.js'
import { SaveMessageUseCase } from '../modules/message/use-cases/save-message/save-message.use-case.js'
import { pendingTransactionStore } from './memory/pending-transaction.store.js'

const saveMessage = new SaveMessageUseCase()

/**
 * Format a parsed expense for user confirmation
 */
function formatExpenseForConfirmation(transaction: AgentResponse): string {
  const lines = ['📝 *Expense parsed:*', '']
  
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
  
  lines.push('', 'Please confirm or cancel this expense.')
  
  return lines.join('\n')
}

/**
 * Format a parsed payment for user confirmation
 */
function formatPaymentForConfirmation(transaction: AgentResponse, recipientName: string): string {
  const lines = ['💸 *Payment parsed:*', '']
  
  lines.push(`• To: ${recipientName}`)
  if (transaction.amount !== null && transaction.currency) {
    lines.push(`• Amount: ${transaction.amount} ${transaction.currency}`)
  } else if (transaction.amount !== null) {
    lines.push(`• Amount: ${transaction.amount}`)
  }
  
  lines.push('', 'Please confirm or cancel this payment.')
  
  return lines.join('\n')
}

/**
 * Format message for ambiguous transaction (could be expense or settlement)
 */
function formatAmbiguousTransaction(transaction: AgentResponse, recipientName: string): string {
  const lines = ['🤔 *I found a transaction but I\'m not sure about the type:*', '']
  
  lines.push(`• Mentioned: "${recipientName}" (not found in group)`)
  if (transaction.amount !== null && transaction.currency) {
    lines.push(`• Amount: ${transaction.amount} ${transaction.currency}`)
  } else if (transaction.amount !== null) {
    lines.push(`• Amount: ${transaction.amount}`)
  }
  if (transaction.item_description) {
    lines.push(`• Description: ${transaction.item_description}`)
  }
  
  lines.push('', 'Is this an expense you paid, or a settlement to someone?')
  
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
          external_id: message.chat.id,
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

      // Handle payment intent - requires recipient validation
      if (isPaymentIntent(agentResponse)) {
        // Payments require a group context
        if (!groupId) {
          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: 'Payments can only be recorded in group chats. Please send this message in a group.'
          }
        }

        // Validate recipient exists in the group
        const recipientName = agentResponse.recipient_name
        if (!recipientName) {
          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: 'I could not identify who you paid. Please mention the person\'s name or @username.'
          }
        }

        const recipient = await groupRepository.findMemberByNameOrUsername(groupId, recipientName)
        if (!recipient) {
          // Recipient not found - create an ambiguous transaction
          // User can choose to save as expense or retry as settlement
          const pendingId = pendingTransactionStore.add({
            chatId: message.chat.id,
            messageId: 0,
            userId,
            groupId,
            provider: message.provider,
            providerUserId: message.user.id,
            providerGroupId: message.chat.id,
            transaction: agentResponse,
            isAmbiguous: true,
            originalRecipientName: recipientName
          })

          const ambiguousText = formatAmbiguousTransaction(agentResponse, recipientName)

          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: ambiguousText,
            buttons: [[
              { text: '🧾 Confirm expense', callbackData: `confirm_expense:${pendingId}` },
              { text: '🤝 Confirm settlement', callbackData: `confirm_settlement:${pendingId}` },
            ], [
              { text: '❌ Cancel', callbackData: `cancel:${pendingId}` }
            ]]
          }
        }

        // Check user is not paying themselves
        if (recipient.userId === userId) {
          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: 'You cannot record a payment to yourself.'
          }
        }

        // Store pending payment with recipient info
        const pendingId = pendingTransactionStore.add({
          chatId: message.chat.id,
          messageId: 0,
          userId,
          groupId,
          provider: message.provider,
          providerUserId: message.user.id,
          providerGroupId: message.chat.id,
          transaction: agentResponse,
          recipientUserId: recipient.userId,
          recipientName: recipient.userName
        })

        const confirmationText = formatPaymentForConfirmation(agentResponse, recipient.userName)

        return {
          provider: message.provider,
          chatId: message.chat.id,
          text: confirmationText,
          buttons: [[
            { text: '✅ Confirm', callbackData: `confirm:${pendingId}` },
            { text: '❌ Cancel', callbackData: `cancel:${pendingId}` }
          ]]
        }
      }

      // Handle expense intent (default)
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

      const confirmationText = formatExpenseForConfirmation(agentResponse)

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
