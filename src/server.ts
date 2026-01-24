import 'dotenv/config';
import { buildApp } from './app.js';
import { telegramPolling } from './services/telegram-polling.service.js';
import { parseMessage } from './core/adapters.js';
import { messageService } from './core/message.service.js';
import {
  sendMessage,
  sendMessageWithButtons,
  answerCallbackQuery,
  editMessageText,
} from './modules/telegram/telegram.api.js';
import { parseCallbackQuery } from './modules/telegram/telegram.adapter.js';
import { pendingTransactionStore } from './core/memory/pending-transaction.store.js';
import { onboardingService } from './services/onboarding.service.js';
import { groupRepository } from './modules/group/group.repository.js';

/**
 * Handle onboarding callback queries (email/pix confirmation buttons)
 */
async function handleOnboardingCallback(callbackQuery: {
  id: string;
  chatId: string;
  messageId: number;
  userId: string;
  data: string;
}): Promise<boolean> {
  const { id, chatId, messageId, data } = callbackQuery;
  const parts = data.split(':');

  console.log(`[Onboarding Callback] Received callback data: ${data}`);

  // Check if this is an onboarding callback
  // Support both full names (legacy/logging) and short codes (production)
  const onboardingCodes = {
    email_confirm: 'ec',
    ec: 'ec',
    email_cancel: 'ex',
    ex: 'ex',
    pix_confirm: 'pc',
    pc: 'pc',
    pix_cancel: 'px',
    px: 'px',
  };

  const actionCode = parts[0] as keyof typeof onboardingCodes;
  if (!onboardingCodes[actionCode]) {
    console.log(`[Onboarding Callback] Not an onboarding callback, skipping`);
    return false;
  }

  // Handle both 3-part (old) and 2-part (new short) formats
  // Old: email_confirm:{pendingId}:{userId}
  // New: ec:{userId}
  const dbUserId = parts.length === 3 ? parts[2] : parts[1];
  const normalizedAction = onboardingCodes[actionCode];

  console.log(
    `[Onboarding Callback] Action: ${actionCode} -> ${normalizedAction}, DB User ID: ${dbUserId}`,
  );

  // Acknowledge the button press immediately
  await answerCallbackQuery(id);

  // Find the group by chatId
  const group = await groupRepository.findByProvider('telegram', chatId);
  if (!group) {
    console.log(`[Onboarding Callback] No group found for chat ${chatId}`);
    return true;
  }

  const groupId = group.id;
  console.log(`[Onboarding Callback] Found group: ${groupId}`);

  switch (normalizedAction) {
    case 'ec':
      console.log(
        `[Onboarding Callback] Confirming email for user ${dbUserId}`,
      );
      await onboardingService.confirmEmail(
        groupId,
        chatId,
        dbUserId,
        messageId,
      );
      break;
    case 'ex':
      console.log(
        `[Onboarding Callback] Cancelling email for user ${dbUserId}`,
      );
      await onboardingService.cancelEmail(groupId, chatId, dbUserId, messageId);
      break;
    case 'pc':
      console.log(`[Onboarding Callback] Confirming PIX for user ${dbUserId}`);
      await onboardingService.confirmPixKey(
        groupId,
        chatId,
        dbUserId,
        messageId,
      );
      break;
    case 'px':
      console.log(`[Onboarding Callback] Cancelling PIX for user ${dbUserId}`);
      await onboardingService.cancelPixKey(
        groupId,
        chatId,
        dbUserId,
        messageId,
      );
      break;
  }

  return true;
}

/**
 * Handle callback queries (button presses) for transaction confirmation
 */
async function handleCallbackQuery(update: unknown): Promise<boolean> {
  const callbackQuery = parseCallbackQuery(update);
  if (!callbackQuery) return false;

  const { id, chatId, messageId, data } = callbackQuery;

  // First, check if this is an onboarding callback
  const wasOnboarding = await handleOnboardingCallback(callbackQuery);
  if (wasOnboarding) return true;

  // Otherwise, handle transaction confirmation
  const [action, pendingId] = data.split(':');

  // Acknowledge the button press immediately
  await answerCallbackQuery(id);

  const pending = pendingTransactionStore.get(pendingId);

  if (!pending) {
    // Transaction expired or already processed
    await editMessageText(
      chatId,
      messageId,
      '⚠️ This transaction has expired or was already processed.',
    );
    return true;
  }

  if (action === 'confirm') {
    // Remove from pending store
    pendingTransactionStore.remove(pendingId);

    // Format success message with transaction details
    const { transaction } = pending;
    const successMessage = [
      '✅ *Transaction confirmed!*',
      '',
      `• Item: ${transaction.item_description || 'N/A'}`,
      `• Amount: ${transaction.amount} ${transaction.currency || ''}`,
      `• Category: ${transaction.category || 'N/A'}`,
    ].join('\n');

    await editMessageText(chatId, messageId, successMessage);
    console.log(`[Telegram] Transaction ${pendingId} confirmed`);

    // TODO: Save to database here if needed
    // await saveTransactionToDatabase(pending)
  } else if (action === 'cancel') {
    // Remove from pending store
    pendingTransactionStore.remove(pendingId);

    await editMessageText(chatId, messageId, '❌ Transaction cancelled.');
    console.log(`[Telegram] Transaction ${pendingId} cancelled`);
  }

  return true;
}

const start = async () => {
  const app = await buildApp();

  // Start Telegram polling
  telegramPolling.onUpdate(async (update) => {
    try {
      // First, check if this is a callback query (button press)
      const wasCallbackQuery = await handleCallbackQuery(update);
      if (wasCallbackQuery) return;

      // Otherwise, process as a regular message
      const message = parseMessage('telegram', update);
      if (!message) return;

      const response = await messageService.handle(message);
      if (response) {
        if (response.buttons && response.buttons.length > 0) {
          // Send message with inline keyboard buttons
          const telegramButtons = response.buttons.map((row) =>
            row.map((btn) => ({
              text: btn.text,
              callback_data: btn.callbackData,
            })),
          );
          await sendMessageWithButtons(
            response.chatId,
            response.text,
            telegramButtons,
          );
        } else {
          // Send plain text message
          await sendMessage(response.chatId, response.text);
        }
      }
    } catch (error) {
      console.error('[Telegram] Error processing update:', error);
    }
  });

  telegramPolling.start();

  try {
    await app.listen({ port: 3000, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();
