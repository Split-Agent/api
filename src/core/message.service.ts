import { IncomingMessage, OutgoingMessage } from './message.types.js';
import { processMessage } from './processors/index.js';
import { agentService } from './agent/agent.service.js';
import { AgentResponse, isErrorResponse } from './agent/schema.types.js';
import { userRepository } from '../modules/user/user.repository.js';
import { groupRepository } from '../modules/group/group.repository.js';
import { SaveMessageUseCase } from '../modules/message/use-cases/save-message/save-message.use-case.js';
import { pendingTransactionStore } from './memory/pending-transaction.store.js';
import { onboardingService } from '../services/onboarding.service.js';
import { usersService } from '../services/users.service.js';

const saveMessage = new SaveMessageUseCase();

/**
 * Format a parsed transaction for user confirmation
 */
function formatTransactionForConfirmation(transaction: AgentResponse): string {
  const lines = ['📝 *Transaction parsed:*', ''];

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

  lines.push('', 'Please confirm or cancel this transaction.');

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

      // Success - store pending transaction and ask for confirmation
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

      const confirmationText = formatTransactionForConfirmation(agentResponse);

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
