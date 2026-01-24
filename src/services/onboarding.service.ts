import {
  onboardingStore,
  PendingUserInfo,
} from '../core/memory/onboarding.store.js';
import { emailExtractorService } from './email-extractor.service.js';
import { usersService } from './users.service.js';
import { groupMembersService } from './group-members.service.js';
import {
  sendMessage,
  sendMessageWithButtons,
  editMessageText,
  getMe,
  getChatAdministrators,
  getChatMemberCount,
} from '../modules/telegram/telegram.api.js';
import { userRepository } from '../modules/user/user.repository.js';

export interface OnboardingUser {
  userId: string;
  providerId: string;
  name: string;
  username?: string;
  hasEmail: boolean;
  hasPixKey: boolean;
}

/**
 * Generate a unique pending ID for confirmation buttons
 */
function generatePendingId(): string {
  return `ob_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

class OnboardingService {
  private botId: string | null = null;

  private async getBotId(): Promise<string> {
    if (this.botId) return this.botId;
    const me = await getMe();
    this.botId = `${me.id}`;
    return this.botId;
  }

  /**
   * Initialize onboarding for a group
   * @param groupId Internal group ID
   * @param chatId Telegram chat ID
   */
  initializeOnboarding(groupId: string, chatId: string): void {
    onboardingStore.getOrCreate(groupId, chatId);
    console.log(
      `[OnboardingService] Initialized onboarding for group ${groupId}`,
    );
  }

  /**
   * Check if group has active onboarding
   */
  hasActiveOnboarding(groupId: string): boolean {
    return onboardingStore.hasActiveOnboarding(groupId);
  }

  /**
   * Check if a user is currently in the onboarding queue
   */
  isUserInOnboarding(groupId: string, userId: string): boolean {
    return !!onboardingStore.getPendingUser(groupId, userId);
  }

  /**
   * Add a user to the onboarding process
   * Checks if they need email or pix_key and starts the flow
   */
  async addUserToOnboarding(
    groupId: string,
    chatId: string,
    user: OnboardingUser,
  ): Promise<void> {
    this.initializeOnboarding(groupId, chatId);

    // Check if user is already in pending
    const existingPending = onboardingStore.getPendingUser(
      groupId,
      user.userId,
    );
    if (existingPending) {
      console.log(
        `[OnboardingService] User ${user.name} already in onboarding queue`,
      );
      return;
    }

    // If user already has email and pix_key, skip
    if (user.hasEmail && user.hasPixKey) {
      console.log(
        `[OnboardingService] User ${user.name} already complete, skipping`,
      );
      return;
    }

    // Add to pending
    const pendingUser: PendingUserInfo = {
      userId: user.userId,
      providerId: user.providerId,
      name: user.name,
      username: user.username,
      awaitingEmail: !user.hasEmail,
      awaitingPixKey: !user.hasPixKey,
    };

    onboardingStore.addPendingUser(groupId, pendingUser);

    // Start asking for missing info
    await this.askNextQuestion(groupId, chatId, user.userId);
  }

  /**
   * Ask the next question for a user (email or pix_key)
   */
  private async askNextQuestion(
    groupId: string,
    chatId: string,
    userId: string,
  ): Promise<void> {
    const pendingUser = onboardingStore.getPendingUser(groupId, userId);
    if (!pendingUser) return;

    const mention = pendingUser.username
      ? `@${pendingUser.username}`
      : pendingUser.name;

    if (pendingUser.awaitingEmail) {
      await sendMessage(
        chatId,
        `👋 ${mention}, what is your email address for registration?`,
      );
      console.log(`[OnboardingService] Asked ${pendingUser.name} for email`);
    } else if (pendingUser.awaitingPixKey) {
      await sendMessage(chatId, `💰 ${mention}, what is your PIX key?`);
      console.log(`[OnboardingService] Asked ${pendingUser.name} for PIX key`);
    }
  }

  /**
   * Process a message from a user during onboarding
   * Tries to extract email or pix_key based on what they're waiting for
   */
  async processUserMessage(
    groupId: string,
    chatId: string,
    userId: string,
    providerId: string,
    messageText: string,
  ): Promise<boolean> {
    const pendingUser = onboardingStore.getPendingUser(groupId, userId);

    // Check if this user is in pending or if we should try to match by providerId
    let targetUser = pendingUser;

    if (!targetUser) {
      // Try to find user by providerId in pending users
      const allPending = onboardingStore.getPendingUsers(groupId);
      targetUser = allPending.find((u) => u.providerId === providerId);

      if (!targetUser) {
        return false; // User not in onboarding
      }
    }

    // If user is awaiting confirmation (pendingEmail or pendingPixKey set),
    // they should use buttons, not text
    if (targetUser.pendingEmail || targetUser.pendingPixKey) {
      console.log(
        `[OnboardingService] User ${targetUser.name} has pending confirmation, ignoring text`,
      );
      return true; // We handled it (by ignoring)
    }

    // Try to extract what they're waiting for
    if (targetUser.awaitingEmail) {
      const extraction = await emailExtractorService.extractEmail(messageText);

      if (extraction.found && extraction.email) {
        // Ask for confirmation
        onboardingStore.updatePendingUser(groupId, targetUser.userId, {
          pendingEmail: extraction.email,
        });

        // Use shortened callback data to fit Telegram's 64 byte limit
        // Format: ec:{userId} (email confirm) or ex:{userId} (email cancel)
        const messageId = await sendMessageWithButtons(
          chatId,
          `📧 ${targetUser.name}, is this your email?\n\n*${extraction.email}*`,
          [
            [
              {
                text: '✅ Yes',
                callback_data: `ec:${targetUser.userId}`,
              },
              {
                text: '❌ No',
                callback_data: `ex:${targetUser.userId}`,
              },
            ],
          ],
        );

        onboardingStore.updatePendingUser(groupId, targetUser.userId, {
          emailConfirmMessageId: messageId,
        });

        console.log(
          `[OnboardingService] Asked ${targetUser.name} to confirm email: ${extraction.email}`,
        );
        return true;
      } else {
        // Could not extract email, ask again
        await sendMessage(
          chatId,
          `❓ I couldn't find an email in your message, ${targetUser.name}. Please send your email address.`,
        );
        return true;
      }
    }

    if (targetUser.awaitingPixKey) {
      const extraction = await emailExtractorService.extractPixKey(messageText);

      if (extraction.found && extraction.pixKey) {
        // Ask for confirmation
        onboardingStore.updatePendingUser(groupId, targetUser.userId, {
          pendingPixKey: extraction.pixKey,
        });

        const typeLabel = extraction.type ? ` (${extraction.type})` : '';
        const messageId = await sendMessageWithButtons(
          chatId,
          `💰 ${targetUser.name}, is this your PIX key?\n\n*${extraction.pixKey}*${typeLabel}`,
          [
            [
              {
                text: '✅ Yes',
                callback_data: `pc:${targetUser.userId}`,
              },
              {
                text: '❌ No',
                callback_data: `px:${targetUser.userId}`,
              },
            ],
          ],
        );

        onboardingStore.updatePendingUser(groupId, targetUser.userId, {
          pixKeyConfirmMessageId: messageId,
        });

        console.log(
          `[OnboardingService] Asked ${targetUser.name} to confirm PIX: ${extraction.pixKey}`,
        );
        return true;
      } else {
        // Could not extract PIX key, ask again
        await sendMessage(
          chatId,
          `❓ I couldn't find a PIX key in your message, ${targetUser.name}. Please send your PIX key.`,
        );
        return true;
      }
    }

    return false;
  }

  /**
   * Handle email confirmation (user clicked "Yes")
   */
  async confirmEmail(
    groupId: string,
    chatId: string,
    userId: string,
    messageId: number,
  ): Promise<void> {
    const pendingUser = onboardingStore.getPendingUser(groupId, userId);
    if (!pendingUser || !pendingUser.pendingEmail) {
      console.log(`[OnboardingService] No pending email for user ${userId}`);
      return;
    }

    try {
      // Save email to database
      await usersService.updateEmail(userId, pendingUser.pendingEmail);

      // Update message to show confirmed
      await editMessageText(
        chatId,
        messageId,
        `✅ Email saved: ${pendingUser.pendingEmail}`,
      );

      // Update pending user state
      onboardingStore.updatePendingUser(groupId, userId, {
        awaitingEmail: false,
        pendingEmail: undefined,
        emailConfirmMessageId: undefined,
      });

      console.log(
        `[OnboardingService] Email confirmed and saved for ${pendingUser.name}`,
      );

      // Ask for next thing (pix_key) or complete
      await this.checkAndContinue(groupId, chatId, userId);
    } catch (error) {
      console.error('[OnboardingService] Error confirming email:', error);
      await sendMessage(chatId, `❌ Error saving email. Please try again.`);
    }
  }

  /**
   * Handle email cancellation (user clicked "No")
   */
  async cancelEmail(
    groupId: string,
    chatId: string,
    userId: string,
    messageId: number,
  ): Promise<void> {
    const pendingUser = onboardingStore.getPendingUser(groupId, userId);
    if (!pendingUser) return;

    // Clear pending email and ask again
    onboardingStore.updatePendingUser(groupId, userId, {
      pendingEmail: undefined,
      emailConfirmMessageId: undefined,
    });

    await editMessageText(
      chatId,
      messageId,
      `❌ Email cancelled. Please send the correct email.`,
    );

    console.log(`[OnboardingService] Email cancelled for ${pendingUser.name}`);
  }

  /**
   * Handle PIX key confirmation (user clicked "Yes")
   */
  async confirmPixKey(
    groupId: string,
    chatId: string,
    userId: string,
    messageId: number,
  ): Promise<void> {
    const pendingUser = onboardingStore.getPendingUser(groupId, userId);
    if (!pendingUser || !pendingUser.pendingPixKey) {
      console.log(`[OnboardingService] No pending PIX key for user ${userId}`);
      return;
    }

    try {
      // Save PIX key to database
      await usersService.updatePixKey(userId, pendingUser.pendingPixKey);

      // Update message to show confirmed
      await editMessageText(
        chatId,
        messageId,
        `✅ PIX key saved: ${pendingUser.pendingPixKey}`,
      );

      // Update pending user state
      onboardingStore.updatePendingUser(groupId, userId, {
        awaitingPixKey: false,
        pendingPixKey: undefined,
        pixKeyConfirmMessageId: undefined,
      });

      console.log(
        `[OnboardingService] PIX key confirmed and saved for ${pendingUser.name}`,
      );

      // Check if onboarding is complete for this user
      await this.checkAndContinue(groupId, chatId, userId);
    } catch (error) {
      console.error('[OnboardingService] Error confirming PIX key:', error);
      await sendMessage(chatId, `❌ Error saving PIX key. Please try again.`);
    }
  }

  /**
   * Handle PIX key cancellation (user clicked "No")
   */
  async cancelPixKey(
    groupId: string,
    chatId: string,
    userId: string,
    messageId: number,
  ): Promise<void> {
    const pendingUser = onboardingStore.getPendingUser(groupId, userId);
    if (!pendingUser) return;

    // Clear pending pix key and ask again
    onboardingStore.updatePendingUser(groupId, userId, {
      pendingPixKey: undefined,
      pixKeyConfirmMessageId: undefined,
    });

    await editMessageText(
      chatId,
      messageId,
      `❌ PIX key cancelled. Please send the correct key.`,
    );

    console.log(
      `[OnboardingService] PIX key cancelled for ${pendingUser.name}`,
    );
  }

  /**
   * Check if user onboarding is complete and continue or finish
   */
  private async checkAndContinue(
    groupId: string,
    chatId: string,
    userId: string,
  ): Promise<void> {
    const pendingUser = onboardingStore.getPendingUser(groupId, userId);
    if (!pendingUser) return;

    if (pendingUser.awaitingEmail) {
      await this.askNextQuestion(groupId, chatId, userId);
    } else if (pendingUser.awaitingPixKey) {
      await this.askNextQuestion(groupId, chatId, userId);
    } else {
      // User is complete!
      await sendMessage(
        chatId,
        `🎉 ${pendingUser.name}, your registration is complete! Thank you.`,
      );

      // Remove from pending
      onboardingStore.removePendingUser(groupId, userId);

      // Check if all users are complete
      const remainingUsers = onboardingStore.getPendingUsers(groupId);
      if (remainingUsers.length === 0) {
        // Before completing, scan for other group members who might need onboarding
        await this.scanGroupMembers(groupId, chatId);

        // Check again after scan
        if (onboardingStore.getPendingUsers(groupId).length === 0) {
          onboardingStore.completeOnboarding(groupId);
          console.log(
            `[OnboardingService] All users onboarded in group ${groupId}`,
          );
          await sendMessage(
            chatId,
            `🚀 Everyone is set! The group is ready to register expenses.`,
          );
        }
      }
    }
  }

  /**
   * Scan group members and add those missing info to onboarding
   */
  async scanGroupMembers(
    groupId: string,
    chatId: string,
    excludeUserId?: string,
  ): Promise<void> {
    console.log(
      `[OnboardingService] Scanning group ${groupId} for missing info`,
    );
    try {
      const botId = await this.getBotId();

      // Proactively fetch administrators to register them if they haven't spoken yet
      try {
        const admins = await getChatAdministrators(chatId);
        for (const admin of admins) {
          // Skip bots
          if (admin.user.is_bot) continue;

          const providerId = `${admin.user.id}`;
          if (providerId === botId) continue;

          // Register user and add as member
          const user = await userRepository.findOrCreate({
            provider: 'telegram',
            provider_id: providerId,
            name:
              admin.user.first_name +
              (admin.user.last_name ? ` ${admin.user.last_name}` : ''),
            username: admin.user.username,
          });

          await groupMembersService.addMember(groupId, user.id);
        }
      } catch (adminError) {
        console.error('[OnboardingService] Error fetching admins:', adminError);
      }

      const membersNeedingHelp =
        await groupMembersService.getMembersNeedingOnboarding(groupId);

      // If we still have missing people, or we suspect there are unregistered people
      const memberCount = await getChatMemberCount(chatId);
      const registeredMembers =
        await groupMembersService.getMembersByGroup(groupId);

      // registeredMembers includes the bot if it's in the DB, but usually bot is not a 'member' in DB
      // memberCount includes the bot
      const unregisteredCount = memberCount - registeredMembers.length - 1; // -1 for the bot

      if (unregisteredCount > 0) {
        console.log(
          `[OnboardingService] Detected ${unregisteredCount} unregistered members in group ${groupId}`,
        );
        await sendMessage(
          chatId,
          `🔍 I see there are ${unregisteredCount} more members here that I don't know yet! Please say "hi" so I can register you and complete the group setup.`,
        );
      }

      for (const member of membersNeedingHelp) {
        // Skip the bot itself if it somehow got registered
        if (member.user.id === botId) continue;

        // Skip explicitly excluded user (the one who just spoke)
        if (excludeUserId && member.user.id === excludeUserId) continue;

        await this.addUserToOnboarding(groupId, chatId, {
          userId: member.user.id,
          providerId: '', // Will be resolved if needed
          name: member.user.name,
          username: undefined,
          hasEmail: !!member.user.email,
          hasPixKey: !!member.user.pix_key,
        });
      }
    } catch (error) {
      console.error('[OnboardingService] Error scanning group members:', error);
    }
  }

  /**
   * Get the state for a group (for callback handling)
   */
  getGroupState(groupId: string) {
    return onboardingStore.get(groupId);
  }

  /**
   * Find group by chat ID (for callback handling)
   */
  findGroupByChatId(chatId: string): string | undefined {
    // This is a simple iteration - in production you might want an index
    // For now we iterate since we don't expect many groups
    // The store is keyed by groupId, not chatId
    return undefined; // We'll handle this differently in server.ts
  }
}

export const onboardingService = new OnboardingService();
