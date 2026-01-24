import 'dotenv/config'
import { buildApp } from './app.js'
import { telegramPolling } from './services/telegram-polling.service.js'
import { parseMessage } from './core/adapters.js'
import { messageService } from './core/message.service.js'
import { 
  sendMessage, 
  sendMessageWithButtons, 
  answerCallbackQuery, 
  editMessageText 
} from './modules/telegram/telegram.api.js'
import { parseCallbackQuery } from './modules/telegram/telegram.adapter.js'
import { pendingTransactionStore } from './core/memory/pending-transaction.store.js'
import { expenseRepository } from './modules/expense/expense.repository.js'

/**
 * Handle callback queries (button presses) for transaction confirmation
 */
async function handleCallbackQuery(update: unknown): Promise<boolean> {
  const callbackQuery = parseCallbackQuery(update)
  if (!callbackQuery) return false

  const { id, chatId, messageId, data } = callbackQuery
  const [action, pendingId] = data.split(':')

  // Acknowledge the button press immediately
  await answerCallbackQuery(id)

  const pending = pendingTransactionStore.get(pendingId)
  
  if (!pending) {
    // Transaction expired or already processed
    await editMessageText(chatId, messageId, '⚠️ This transaction has expired or was already processed.')
    return true
  }

  if (action === 'confirm') {
    // Remove from pending store
    pendingTransactionStore.remove(pendingId)
    
    const { transaction, groupId, userId } = pending
    
    // Save as expense if this is a group transaction
    let savedExpense = false
    if (groupId && userId && transaction.amount !== null) {
      try {
        const amountCents = Math.round(transaction.amount * 100)
        await expenseRepository.create({
          group_id: groupId,
          paid_by_user_id: userId,
          description: transaction.item_description || 'Expense',
          amount_cents: amountCents
        })
        savedExpense = true
        console.log(`[Telegram] Expense saved: ${transaction.item_description} - ${transaction.amount} ${transaction.currency || ''}`)
      } catch (error) {
        console.error('[Telegram] Failed to save expense:', error)
      }
    }
    
    // Format success message with transaction details
    const successMessage = [
      '✅ *Transaction confirmed!*',
      '',
      `• Item: ${transaction.item_description || 'N/A'}`,
      `• Amount: ${transaction.amount} ${transaction.currency || ''}`,
      `• Category: ${transaction.category || 'N/A'}`,
      ...(savedExpense ? ['', '💾 _Saved to group expenses_'] : [])
    ].join('\n')
    
    await editMessageText(chatId, messageId, successMessage)
    console.log(`[Telegram] Transaction ${pendingId} confirmed`)
    
  } else if (action === 'cancel') {
    // Remove from pending store
    pendingTransactionStore.remove(pendingId)
    
    await editMessageText(chatId, messageId, '❌ Transaction cancelled.')
    console.log(`[Telegram] Transaction ${pendingId} cancelled`)
  }

  return true
}

const start = async () => {
  const app = await buildApp()

  // Start Telegram polling
  telegramPolling.onUpdate(async (update) => {
    try {
      // First, check if this is a callback query (button press)
      const wasCallbackQuery = await handleCallbackQuery(update)
      if (wasCallbackQuery) return

      // Otherwise, process as a regular message
      const message = parseMessage('telegram', update)
      if (!message) return

      const response = await messageService.handle(message)
      if (response) {
        if (response.buttons && response.buttons.length > 0) {
          // Send message with inline keyboard buttons
          const telegramButtons = response.buttons.map(row =>
            row.map(btn => ({ text: btn.text, callback_data: btn.callbackData }))
          )
          await sendMessageWithButtons(response.chatId, response.text, telegramButtons)
        } else {
          // Send plain text message
          await sendMessage(response.chatId, response.text)
        }
      }
    } catch (error) {
      console.error('[Telegram] Error processing update:', error)
    }
  })

  telegramPolling.start()

  try {
    await app.listen({ port: 3000, host: '0.0.0.0' })
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }
}

start()
