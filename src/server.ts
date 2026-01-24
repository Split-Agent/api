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
  editMessageWithButtons,
} from './modules/telegram/telegram.api.js';
import { parseCallbackQuery } from './modules/telegram/telegram.adapter.js';
import { pendingTransactionStore } from './core/memory/pending-transaction.store.js';
import { expenseRepository } from './modules/expense/expense.repository.js';
import { settlementRepository } from './modules/settlement/settlement.repository.js';
import { groupRepository } from './modules/group/group.repository.js';
import { onboardingService } from './services/onboarding.service.js';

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

    const { transaction, groupId, userId, recipientUserId, recipientName } =
      pending;

    // Check if this is a payment (has recipientUserId)
    if (recipientUserId && groupId && userId && transaction.amount !== null) {
      // Save as settlement (payment to another user)
      try {
        const amountCents = Math.round(transaction.amount * 100);
        await settlementRepository.create({
          group_id: groupId,
          from_user_id: userId,
          to_user_id: recipientUserId,
          amount_cents: amountCents,
          status: 'paid',
        });

        const successMessage = [
          '✅ *Payment recorded!*',
          '',
          `• To: ${recipientName}`,
          `• Amount: ${transaction.amount} ${transaction.currency || ''}`,
          '',
          '💾 _Saved to group settlements_',
        ].join('\n');

        await editMessageText(chatId, messageId, successMessage);
        console.log(
          `[Telegram] Payment saved: ${transaction.amount} ${transaction.currency || ''} to ${recipientName}`,
        );
      } catch (error) {
        console.error('[Telegram] Failed to save payment:', error);
        await editMessageText(
          chatId,
          messageId,
          '❌ Failed to save payment. Please try again.',
        );
      }
    } else {
      // Save as expense (regular transaction)
      let savedExpense = false;
      if (groupId && userId && transaction.amount !== null) {
        try {
          const amountCents = Math.round(transaction.amount * 100);
          await expenseRepository.create({
            group_id: groupId,
            paid_by_user_id: userId,
            description: transaction.item_description || 'Expense',
            amount_cents: amountCents,
          });
          savedExpense = true;
          console.log(
            `[Telegram] Expense saved: ${transaction.item_description} - ${transaction.amount} ${transaction.currency || ''}`,
          );

          // Reply to email if source is email and expense was saved
          if (pending.source === 'email' && pending.emailReplyTo) {
            import('./services/email-processor.service.js').then(
              ({ emailProcessorService }) => {
                emailProcessorService.replyToEmail(
                  pending.emailReplyTo!,
                  pending.emailSubject || 'Expense Update',
                  `✅ Expense confirmed!\n\nItem: ${transaction.item_description}\nAmount: ${transaction.amount} ${transaction.currency || ''}\n\nRecorded in group.`,
                );
              },
            );
          }
        } catch (error) {
          console.error('[Telegram] Failed to save expense:', error);
        }
      }

      // Format success message with transaction details
      const successMessage = [
        '✅ *Expense confirmed!*',
        '',
        `• Item: ${transaction.item_description || 'N/A'}`,
        `• Amount: ${transaction.amount} ${transaction.currency || ''}`,
        `• Category: ${transaction.category || 'N/A'}`,
        ...(savedExpense ? ['', '💾 _Saved to group expenses_'] : []),
      ].join('\n');

      await editMessageText(chatId, messageId, successMessage);
      console.log(`[Telegram] Expense ${pendingId} confirmed`);
    }
  } else if (action === 'confirm_expense') {
    // Handle ambiguous transaction confirmed as expense
    pendingTransactionStore.remove(pendingId);

    const { transaction, groupId, userId } = pending;

    let savedExpense = false;
    if (groupId && userId && transaction.amount !== null) {
      try {
        const amountCents = Math.round(transaction.amount * 100);
        await expenseRepository.create({
          group_id: groupId,
          paid_by_user_id: userId,
          description:
            transaction.item_description ||
            transaction.recipient_name ||
            'Expense',
          amount_cents: amountCents,
        });
        savedExpense = true;
        console.log(
          `[Telegram] Ambiguous transaction saved as expense: ${transaction.amount} ${transaction.currency || ''}`,
        );

        // Reply to email if source is email
        if (pending.source === 'email' && pending.emailReplyTo) {
          import('./services/email-processor.service.js').then(
            ({ emailProcessorService }) => {
              emailProcessorService.replyToEmail(
                pending.emailReplyTo!,
                pending.emailSubject || 'Expense Update',
                `✅ Expense confirmed!\n\nItem: ${transaction.item_description}\nAmount: ${transaction.amount} ${transaction.currency || ''}\n\nRecorded in group.`,
              );
            },
          );
        }
      } catch (error) {
        console.error('[Telegram] Failed to save expense:', error);
      }
    }

    const successMessage = [
      '🧾 *Expense confirmed!*',
      '',
      `• Item: ${transaction.item_description || transaction.recipient_name || 'Expense'}`,
      `• Amount: ${transaction.amount} ${transaction.currency || ''}`,
      ...(transaction.category ? [`• Category: ${transaction.category}`] : []),
      ...(savedExpense ? ['', '💾 _Saved to group expenses_'] : []),
    ].join('\n');

    await editMessageText(chatId, messageId, successMessage);
  } else if (action === 'confirm_settlement') {
    // Handle ambiguous transaction confirmed as settlement
    // Show list of group members to select the recipient
    const { transaction, groupId, userId, originalRecipientName } = pending;

    if (!groupId) {
      pendingTransactionStore.remove(pendingId);
      await editMessageText(
        chatId,
        messageId,
        '❌ Settlements can only be recorded in group chats.',
      );
      return true;
    }

    // Get all group members
    const members = await groupRepository.getMembers(groupId);

    // Filter out the current user (can't pay yourself)
    const otherMembers = members.filter((m) => m.userId !== userId);

    if (otherMembers.length === 0) {
      pendingTransactionStore.remove(pendingId);
      await editMessageText(
        chatId,
        messageId,
        '❌ No other members found in this group. Ask others to send a message first.',
      );
      return true;
    }

    // Store recipient options in pending transaction for index-based lookup
    // This keeps callback_data under Telegram's 64-byte limit
    pending.recipientOptions = otherMembers.map((m) => ({
      userId: m.userId,
      userName: m.userName,
    }));

    // Create buttons for each member using index (max 2 per row for better display)
    // Using short prefix 'sr' instead of 'select_recipient' to save bytes
    const memberButtons: Array<Array<{ text: string; callback_data: string }>> =
      [];
    for (let i = 0; i < otherMembers.length; i += 2) {
      const row: Array<{ text: string; callback_data: string }> = [];
      row.push({
        text: otherMembers[i].userName,
        callback_data: `sr:${pendingId}:${i}`,
      });
      if (otherMembers[i + 1]) {
        row.push({
          text: otherMembers[i + 1].userName,
          callback_data: `sr:${pendingId}:${i + 1}`,
        });
      }
      memberButtons.push(row);
    }
    // Add cancel button
    memberButtons.push([
      { text: '❌ Cancel', callback_data: `cancel:${pendingId}` },
    ]);

    const selectMessage = [
      '🤝 *Select who you paid:*',
      '',
      `• Amount: ${transaction.amount} ${transaction.currency || ''}`,
      ...(originalRecipientName
        ? [`• Originally mentioned: "${originalRecipientName}"`]
        : []),
      '',
      'Choose the recipient from the list below:',
    ].join('\n');

    await editMessageWithButtons(
      chatId,
      messageId,
      selectMessage,
      memberButtons,
    );
    console.log(
      `[Telegram] Showing ${otherMembers.length} group members for settlement selection`,
    );
  } else if (action === 'select_recipient' || action === 'sr') {
    // Handle recipient selection for settlement
    // Supports both 'sr' (short, index-based) and 'select_recipient' (legacy, userId-based)
    const thirdPart = data.split(':')[2];

    if (!thirdPart) {
      await editMessageText(
        chatId,
        messageId,
        '❌ Invalid recipient selection.',
      );
      return true;
    }

    const { transaction, groupId, userId, recipientOptions } = pending;

    // Determine recipientUserId and recipientName based on format
    let recipientUserId: string;
    let recipientName: string;

    if (action === 'sr' && recipientOptions) {
      // New index-based format: sr:pendingId:index
      const index = parseInt(thirdPart, 10);
      if (isNaN(index) || index < 0 || index >= recipientOptions.length) {
        await editMessageText(
          chatId,
          messageId,
          '❌ Invalid recipient selection.',
        );
        return true;
      }
      recipientUserId = recipientOptions[index].userId;
      recipientName = recipientOptions[index].userName;
    } else {
      // Legacy format: select_recipient:pendingId:userId
      recipientUserId = thirdPart;
      // Need to look up the name
      const members = await groupRepository.getMembers(groupId!);
      const recipient = members.find((m) => m.userId === recipientUserId);
      recipientName = recipient?.userName || 'Unknown';
    }

    pendingTransactionStore.remove(pendingId);

    if (!groupId || !userId || transaction.amount === null) {
      await editMessageText(
        chatId,
        messageId,
        '❌ Missing required data for settlement.',
      );
      return true;
    }

    try {
      const amountCents = Math.round(transaction.amount * 100);
      await settlementRepository.create({
        group_id: groupId,
        from_user_id: userId,
        to_user_id: recipientUserId,
        amount_cents: amountCents,
        status: 'paid',
      });

      const successMessage = [
        '✅ *Payment recorded!*',
        '',
        `• To: ${recipientName}`,
        `• Amount: ${transaction.amount} ${transaction.currency || ''}`,
        '',
        '💾 _Saved to group settlements_',
      ].join('\n');

      await editMessageText(chatId, messageId, successMessage);
      console.log(
        `[Telegram] Settlement saved: ${transaction.amount} ${transaction.currency || ''} to ${recipientName}`,
      );

      // Reply to email if source is email
      if (pending.source === 'email' && pending.emailReplyTo) {
        import('./services/email-processor.service.js').then(
          ({ emailProcessorService }) => {
            emailProcessorService.replyToEmail(
              pending.emailReplyTo!,
              pending.emailSubject || 'Expense Update',
              `✅ Payment confirmed!\n\nTo: ${recipientName}\nAmount: ${transaction.amount} ${transaction.currency || ''}\n\nRecorded in group.`,
            );
          },
        );
      }
    } catch (error) {
      console.error('[Telegram] Failed to save settlement:', error);
      await editMessageText(
        chatId,
        messageId,
        '❌ Failed to save settlement. Please try again.',
      );
    }
  } else if (action === 'cancel') {
    // Remove from pending store
    pendingTransactionStore.remove(pendingId);

    await editMessageText(chatId, messageId, '❌ Transaction cancelled.');
    console.log(`[Telegram] Transaction ${pendingId} cancelled`);

    // Reply to email if source is email
    if (pending.source === 'email' && pending.emailReplyTo) {
      import('./services/email-processor.service.js').then(
        ({ emailProcessorService }) => {
          emailProcessorService.replyToEmail(
            pending.emailReplyTo!,
            pending.emailSubject || 'Expense Update',
            `❌ Transaction rejected by group members.`,
          );
        },
      );
    }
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

  // Add Resend Webhook
  app.post('/webhooks/resend', async (request, reply) => {
    try {
      // Resend sends the payload in the body
      // We assume simple payload for now, or match Resend schema
      const payload = request.body as any;
      console.log('[Resend Webhook] Received email:', payload);

      // Trigger async processing (don't block webhook response)
      import('./services/email-processor.service.js').then(
        ({ emailProcessorService }) => {
          emailProcessorService.processIncomingEmail(payload).catch((err) => {
            console.error('[Resend Webhook] Error in async processing:', err);
          });
        },
      );

      return reply.status(200).send({ ok: true });
    } catch (err) {
      console.error('[Resend Webhook] Error:', err);
      return reply
        .status(500)
        .send({ ok: false, error: 'Internal Server Error' });
    }
  });

  try {
    await app.listen({ port: 3000, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();
