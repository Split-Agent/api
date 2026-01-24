import { IncomingMessage, OutgoingMessage } from './message.types.js';
import { processMessage } from './processors/index.js';
import { agentService } from './agent/agent.service.js';
import {
  AgentResponse,
  isErrorResponse,
  isPaymentIntent,
} from './agent/schema.types.js';
import { userRepository } from '../modules/user/user.repository.js';
import { groupRepository } from '../modules/group/group.repository.js';
import { expenseRepository } from '../modules/expense/expense.repository.js';
import { settlementRepository } from '../modules/settlement/settlement.repository.js';
import { SaveMessageUseCase } from '../modules/message/use-cases/save-message/save-message.use-case.js';
import { pendingTransactionStore } from './memory/pending-transaction.store.js';
import { onboardingService } from '../services/onboarding.service.js';
import { usersService } from '../services/users.service.js';
import { sendMessage, sendPhoto } from '../modules/telegram/telegram.api.js';

const saveMessage = new SaveMessageUseCase();

/**
 * Format a parsed expense for user confirmation
 */
function formatExpenseForConfirmation(transaction: AgentResponse): string {
  const lines = ['📝 *Expense parsed:*', ''];

  if (transaction.item_description) {
    lines.push(`• Item: ${transaction.item_description}`);
  }
  if (transaction.amount !== null && transaction.currency) {
    lines.push(`• Amount: ${transaction.amount} ${transaction.currency}`);
  } else if (transaction.amount !== null) {
    lines.push(`• Amount: ${transaction.amount}`);
  }
  if (transaction.category) {
    lines.push(`• Category: ${transaction.category}`);
  }

  lines.push('', 'Please confirm or cancel this expense.');

  return lines.join('\n');
}

/**
 * Format a parsed payment for user confirmation
 */
function formatPaymentForConfirmation(
  transaction: AgentResponse,
  recipientName: string,
): string {
  const lines = ['💸 *Payment parsed:*', ''];

  lines.push(`• To: ${recipientName}`);
  if (transaction.amount !== null && transaction.currency) {
    lines.push(`• Amount: ${transaction.amount} ${transaction.currency}`);
  } else if (transaction.amount !== null) {
    lines.push(`• Amount: ${transaction.amount}`);
  }

  lines.push('', 'Please confirm or cancel this payment.');

  return lines.join('\n');
}

/**
 * Format message for ambiguous transaction (could be expense or settlement)
 */
function formatAmbiguousTransaction(
  transaction: AgentResponse,
  recipientName: string,
): string {
  const lines = [
    "🤔 *I found a transaction but I'm not sure about the type:*",
    '',
  ];

  lines.push(`• Mentioned: "${recipientName}" (not found in group)`);
  if (transaction.amount !== null && transaction.currency) {
    lines.push(`• Amount: ${transaction.amount} ${transaction.currency}`);
  } else if (transaction.amount !== null) {
    lines.push(`• Amount: ${transaction.amount}`);
  }
  if (transaction.item_description) {
    lines.push(`• Description: ${transaction.item_description}`);
  }

  lines.push('', 'Is this an expense you paid, or a settlement to someone?');

  return lines.join('\n');
}

export class MessageService {
  async handle(message: IncomingMessage): Promise<OutgoingMessage | null> {
    const contentTypes = message.content.map((c) => c.type).join(', ');
    console.log(
      `[${message.provider}] Message from ${message.user.name} with content: ${contentTypes}`,
    );

    // Create user if not exists
    let userId: string | undefined;
    let groupId: string | undefined;
    let userHasEmail = false;
    let userHasPixKey = false;
    let userNeedsOnboarding = false;

    try {
      const user = await userRepository.findOrCreate({
        provider: message.provider,
        provider_id: message.user.id,
        name: message.user.name,
        username: message.user.username,
      });
      userId = user.id;
      console.log(`[${message.provider}] User resolved: ${user.id}`);

      // Get user details to check email and pix_key
      const userDetails = await usersService.getUserWithDetails(user.id);
      if (userDetails) {
        userHasEmail = !!userDetails.email;
        userHasPixKey = !!userDetails.pix_key;
      }

      // Create group if not exists (only for group chats)
      if (message.chat.type === 'group') {
        const group = await groupRepository.findOrCreate({
          provider: message.provider,
          external_id: message.chat.id,
          title: message.chat.title,
        });
        groupId = group.id;
        console.log(`[${message.provider}] Group resolved: ${group.id}`);

        // Add user as member of the group
        await groupRepository.addMember(group.id, user.id);

        // Check if user is ALREADY being onboarded BEFORE we scan or update
        // This is critical to avoid double-processing if scan adds them
        const wasAlreadyInOnboarding = onboardingService.isUserInOnboarding(
          group.id,
          user.id,
        );

        if (groupId) {
          // Always scan for other members who might be missing info
          // Pass the current user.id to EXCLUDE them from being added via scan
          // (They will be handled by the explicit block below)
          await onboardingService.scanGroupMembers(
            groupId,
            message.chat.id,
            user.id,
          );
        }

        // Start onboarding flow for this user if they need it
        if (!userHasEmail || !userHasPixKey) {
          userNeedsOnboarding = true;

          await onboardingService.addUserToOnboarding(
            group.id,
            message.chat.id,
            {
              userId: user.id,
              providerId: message.user.id,
              name: message.user.name,
              username: message.user.username,
              hasEmail: userHasEmail,
              hasPixKey: userHasPixKey,
            },
          );

          // If they were already in onboarding before this message,
          // then this message is likely a reply to a question
          if (wasAlreadyInOnboarding) {
            console.log(
              `[${message.provider}] User ${user.name} was already in onboarding, processing message as potential reply`,
            );
            userNeedsOnboarding = false;
          }
        }
      }
    } catch (error) {
      console.error('Error creating user/group:', error);
    }

    // Handle Telegram-specific join/leave events for member discovery
    if (message.provider === 'telegram' && groupId) {
      const raw = message.raw as any;
      const telegramMessage = raw.message;

      if (telegramMessage?.new_chat_members) {
        console.log(
          `[Telegram] Processing ${telegramMessage.new_chat_members.length} new members`,
        );
        for (const tgUser of telegramMessage.new_chat_members) {
          if (tgUser.is_bot) continue;
          try {
            const newUser = await userRepository.findOrCreate({
              provider: 'telegram',
              provider_id: String(tgUser.id),
              name: [tgUser.first_name, tgUser.last_name]
                .filter(Boolean)
                .join(' '),
              username: tgUser.username,
            });
            await groupRepository.addMember(groupId, newUser.id);
            console.log(`[Telegram] Registered new member: ${newUser.name}`);
          } catch (error) {
            console.error('[Telegram] Error registering new member:', error);
          }
        }
        // Trigger scan to onboard new members
        await onboardingService.scanGroupMembers(groupId, message.chat.id);
      }
    }

    // Get text content for onboarding processing
    const textContent = message.content
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .filter(Boolean)
      .join(' ');

    // If in a group and user is in onboarding, try to process their message
    // If they initiated onboarding just now (userNeedsOnboarding=true), we skip this
    // If they were scanned (userNeedsOnboarding=false per logic above), we process this
    if (groupId && userId && textContent && !userNeedsOnboarding) {
      if (textContent.startsWith('/balance')) {
        console.log(
          `[MessageService] Processing /balance command for group ${groupId}`,
        );
        try {
          // 1. Fetch expenses for itemized list
          const expenses = await expenseRepository.findByGroup(groupId);

          if (expenses.length === 0) {
            return {
              provider: message.provider,
              chatId: message.chat.id,
              text: 'No expenses found for this group.',
            };
          }

          // 2. Fetch group balance summary
          const balances = await expenseRepository.getGroupBalance(groupId);

          // 3. Format helper
          const formatCurrency = (amountCents: number) => {
            const amount = amountCents / 100;
            return amount.toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            });
          };

          const lines = ['📊 *Group Expenses Report*', ''];

          // --- Itemized List ---
          const expensesByUser = new Map<
            string,
            { name: string; total: number; items: typeof expenses }
          >();

          for (const expense of expenses) {
            const payerName = expense.paid_by?.name || 'Unknown';
            const userId = expense.paid_by_user_id;

            if (!expensesByUser.has(userId)) {
              expensesByUser.set(userId, {
                name: payerName,
                total: 0,
                items: [],
              });
            }

            const userGroup = expensesByUser.get(userId)!;
            userGroup.total += expense.amount_cents;
            userGroup.items.push(expense);
          }

          for (const [_, group] of expensesByUser) {
            lines.push(
              `👤 *${group.name}* (Total: ${formatCurrency(group.total)})`,
            );
            for (const item of group.items) {
              lines.push(
                `• ${item.description}: ${formatCurrency(item.amount_cents)}`,
              );
            }
            lines.push('');
          }

          // --- Balance Summary ---
          if (balances.length > 0) {
            lines.push('⚖️ *Final Balances*', '');

            for (const balance of balances) {
              const { user_name, balance_cents } = balance;
              const amountFormatted = formatCurrency(Math.abs(balance_cents));

              if (balance_cents > 0) {
                // Positive balance = To Receive
                lines.push(`🟢 *${user_name}* receives ${amountFormatted}`);
              } else if (balance_cents < 0) {
                // Negative balance = To Pay
                lines.push(`🔴 *${user_name}* owes ${amountFormatted}`);
              } else {
                lines.push(`⚪ *${user_name}* is settled`);
              }
            }
          }

          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: lines.join('\n'),
          };
        } catch (error) {
          console.error('Error processing /balance:', error);
          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: 'Error retrieving balance.',
          };
        }
      }

      if (textContent.startsWith('/email')) {
        console.log(
          `[MessageService] Processing /email command for group ${groupId}`,
        );
        const email = `${groupId}@brorlandi.xyz`;
        const text = [
          '📧 *Inbound Email Address Powered by Resend*',
          '',
          'Forward your expense emails (receipts, invoices) to:',
          `\`${email}\``,
        ].join('\n');

        return {
          provider: message.provider,
          chatId: message.chat.id,
          text,
        };
      }

      if (textContent.startsWith('/pay')) {
        console.log(
          `[MessageService] Processing /pay command for group ${groupId}`,
        );
        try {
          // 1. Delete existing pending settlements (recalculate fresh)
          await settlementRepository.deletePendingByGroup(groupId);

          // 2. Calculate simplified debts
          // We try to get group title for PIX description
          let groupTitle = 'SplitAgent Group';
          if (
            'title' in message.chat &&
            typeof message.chat.title === 'string'
          ) {
            groupTitle = message.chat.title;
          }

          const suggestedSettlements =
            await settlementRepository.calculateForGroup(groupId, groupTitle);

          if (suggestedSettlements.length === 0) {
            return {
              provider: message.provider,
              chatId: message.chat.id,
              text: 'No payments needed! Everyone is settled. ✅',
            };
          }

          // 3. Save new pending settlements
          // We need to add 'status: pending' to the DTOs
          const settlementsToCreate = suggestedSettlements.map((s) => ({
            ...s,
            status: 'pending' as const,
          }));

          await settlementRepository.createMultiple(settlementsToCreate);

          // 4. Fetch created settlements with user names for display
          const savedSettlements =
            await settlementRepository.findByGroup(groupId);
          const pendingSettlements = savedSettlements.filter(
            (s) => s.status === 'pending',
          );

          const lines = ['💸 *Transfers to Settle Up*', ''];

          const formatCurrency = (amountCents: number) => {
            const amount = amountCents / 100;
            return amount.toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            });
          };

          for (const settlement of pendingSettlements) {
            const from = settlement.from_user?.name || 'Unknown';
            const to = settlement.to_user?.name || 'Unknown';
            const amount = formatCurrency(settlement.amount_cents);

            lines.push(`➡️ *${from}* pays *${to}*: ${amount}`);
          }

          lines.push('', 'Make these transfers to settle the group debts.');

          // Send summary message first
          await sendMessage(message.chat.id, lines.join('\n'));

          // Send individual PIX messages
          for (const settlement of pendingSettlements) {
            if (settlement.pix_code) {
              const from = settlement.from_user?.name || 'Unknown';
              const to = settlement.to_user?.name || 'Unknown';
              const amount = formatCurrency(settlement.amount_cents);

              const pixMessage = [
                `📱 DICT/PIX for *${from}* to pay *${to}*`,
                `Value: R$ ${amount}`,
                '',
                'Copy the code below:',
                `\`${settlement.pix_code}\``,
              ].join('\n');

              await sendMessage(message.chat.id, pixMessage);

              try {
                // Generate and send QR Code
                const { toBuffer } = await import('qrcode');
                const qrBuffer = await toBuffer(settlement.pix_code, {
                  width: 400,
                  margin: 2,
                  color: {
                    dark: '#000000',
                    light: '#FFFFFF',
                  },
                });

                await sendPhoto(
                  message.chat.id.toString(),
                  qrBuffer,
                  `QR Code for R$ ${amount}`,
                );
              } catch (qrError) {
                console.error('Error sending QR Code:', qrError);
              }
            }
          }

          // Return null since we already sent messages manually
          return null;
        } catch (error) {
          console.error('Error processing /pay:', error);
          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: 'Error calculating payments.',
          };
        }
      }

      const handled = await onboardingService.processUserMessage(
        groupId,
        message.chat.id,
        userId,
        message.user.id,
        textContent,
      );

      if (handled) {
        // Message was handled by onboarding, save it and exit
        try {
          await saveMessage.execute({
            provider: message.provider,
            provider_user_id: message.user.id,
            provider_group_id:
              message.chat.type === 'group' ? message.chat.id : undefined,
            user_id: userId,
            group_id: groupId,
            content: textContent || '[non-text content]',
            type: message.content[0]?.type || 'text',
          });
        } catch (error) {
          console.error('Error saving message:', error);
        }
        return null; // No response needed, onboarding service already sent messages
      }
    }

    // If user needs onboarding (and we just added them), don't process with LLM
    // skipping processUserMessage above ensures we don't try to parse 'hi' as email/pix
    if (userNeedsOnboarding && groupId) {
      console.log(
        `[${message.provider}] User needs onboarding, skipping LLM processing`,
      );
      try {
        await saveMessage.execute({
          provider: message.provider,
          provider_user_id: message.user.id,
          provider_group_id:
            message.chat.type === 'group' ? message.chat.id : undefined,
          user_id: userId,
          group_id: groupId,
          content: textContent || '[non-text content]',
          type: message.content[0]?.type || 'text',
        });
      } catch (error) {
        console.error('Error saving message:', error);
      }
      return null; // Onboarding flow will handle the response
    }

    try {
      // Step 1: Process the message content (download files, transcribe audio, extract PDF text)
      console.log('Processing message content...');
      const processedMessage = await processMessage(message);

      // Save message to database
      const processedTextContent = processedMessage.content
        .filter((c) => c.type === 'text')
        .map((c) => c.text)
        .join(' ');

      try {
        await saveMessage.execute({
          provider: message.provider,
          provider_user_id: message.user.id,
          provider_group_id:
            message.chat.type === 'group' ? message.chat.id : undefined,
          user_id: userId,
          group_id: groupId,
          content: processedTextContent || '[non-text content]',
          type: processedMessage.content[0]?.type || 'text',
        });
        console.log(`[${message.provider}] Message saved to database`);
      } catch (error) {
        console.error('Error saving message:', error);
      }

      // Step 2: Send to agent for LLM processing
      console.log('Sending to agent for processing...');
      const agentResponse = await agentService.process(processedMessage);

      // Step 3: Format the response
      if (isErrorResponse(agentResponse)) {
        // If the agent needs more information, send the request message
        return {
          provider: message.provider,
          chatId: message.chat.id,
          text: agentResponse.message,
        };
      }

      // Handle payment intent - requires recipient validation
      if (isPaymentIntent(agentResponse)) {
        // Payments require a group context
        if (!groupId) {
          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: 'Payments can only be recorded in group chats. Please send this message in a group.',
          };
        }

        // Validate recipient exists in the group
        const recipientName = agentResponse.recipient_name;
        if (!recipientName) {
          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: "I could not identify who you paid. Please mention the person's name or @username.",
          };
        }

        const recipient = await groupRepository.findMemberByNameOrUsername(
          groupId,
          recipientName,
        );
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
            originalRecipientName: recipientName,
          });

          const ambiguousText = formatAmbiguousTransaction(
            agentResponse,
            recipientName,
          );

          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: ambiguousText,
            buttons: [
              [
                {
                  text: '🧾 Confirm expense',
                  callbackData: `confirm_expense:${pendingId}`,
                },
                {
                  text: '🤝 Confirm settlement',
                  callbackData: `confirm_settlement:${pendingId}`,
                },
              ],
              [{ text: '❌ Cancel', callbackData: `cancel:${pendingId}` }],
            ],
          };
        }

        // Check user is not paying themselves
        if (recipient.userId === userId) {
          return {
            provider: message.provider,
            chatId: message.chat.id,
            text: 'You cannot record a payment to yourself.',
          };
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
          recipientName: recipient.userName,
        });

        const confirmationText = formatPaymentForConfirmation(
          agentResponse,
          recipient.userName,
        );

        return {
          provider: message.provider,
          chatId: message.chat.id,
          text: confirmationText,
          buttons: [
            [
              { text: '✅ Confirm', callbackData: `confirm:${pendingId}` },
              { text: '❌ Cancel', callbackData: `cancel:${pendingId}` },
            ],
          ],
        };
      }

      // Handle expense intent (default)
      const pendingId = pendingTransactionStore.add({
        chatId: message.chat.id,
        messageId: 0, // Will be set after sending
        userId,
        groupId,
        provider: message.provider,
        providerUserId: message.user.id,
        providerGroupId:
          message.chat.type === 'group' ? message.chat.id : undefined,
        transaction: agentResponse,
      });

      const confirmationText = formatExpenseForConfirmation(agentResponse);

      return {
        provider: message.provider,
        chatId: message.chat.id,
        text: confirmationText,
        buttons: [
          [
            { text: '✅ Confirm', callbackData: `confirm:${pendingId}` },
            { text: '❌ Cancel', callbackData: `cancel:${pendingId}` },
          ],
        ],
      };
    } catch (error) {
      console.error('Error processing message:', error);

      return {
        provider: message.provider,
        chatId: message.chat.id,
        text: 'Sorry, I encountered an error processing your message. Please try again.',
      };
    }
  }
}

export const messageService = new MessageService();
