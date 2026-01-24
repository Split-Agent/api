import { Resend } from 'resend';
import { groupRepository } from '../modules/group/group.repository.js';
import { agentService } from '../core/agent/agent.service.js';
import { pendingTransactionStore } from '../core/memory/pending-transaction.store.js';
import { sendMessageWithButtons } from '../modules/telegram/telegram.api.js';

const resend = new Resend(process.env.RESEND_API_KEY);

interface ResendWebhookPayload {
  to: string[];
  from: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: any[];
}

class EmailProcessorService {
  /**
   * Process an incoming email webhook from Resend
   */
  async processIncomingEmail(payload: ResendWebhookPayload) {
    if (!payload || !payload.to) {
      console.error(
        '[EmailProcessor] Invalid payload received (missing to/from):',
        JSON.stringify(payload),
      );
      return;
    }

    // Ensure 'to' is an array
    const recipients = Array.isArray(payload.to) ? payload.to : [payload.to];

    console.log(
      `[EmailProcessor] Processing email from ${payload.from} to ${recipients.join(', ')}`,
    );

    // 1. Extract group_id from recipient email
    // Format: <group_id>@brorlandi.xyz
    const recipient = recipients.find((email) =>
      email.endsWith('@brorlandi.xyz'),
    );

    if (!recipient) {
      console.log('[EmailProcessor] No matching recipient found');
      return;
    }

    const groupId = recipient.split('@')[0];

    // 2. Validate group existence
    const group = await groupRepository.findById(groupId);
    // Note: We need a way to find group by ID which allows getting external_id (chatId)
    // The current findById returns the group record, but we need to ensure we have the external_id (Telegram Chat ID)

    if (!group) {
      console.error(`[EmailProcessor] Group not found: ${groupId}`);
      return;
    }

    if (group.provider !== 'telegram') {
      console.error(
        `[EmailProcessor] Group provider not supported: ${group.provider}`,
      );
      return;
    }

    const chatId = group.external_id;

    // 3. Process content with Agent
    // We treat the email body as a message
    // TODO: Handle attachments (PDF parsing, etc) if needed later

    const processedMessage = {
      provider: 'email' as const,
      messageId: `email-${Date.now()}`,
      raw: payload,
      chat: { id: chatId, type: 'group' as const },
      user: { id: `email:${payload.from}`, name: payload.from }, // Virtual user for email sender
      content: [
        {
          type: 'text' as const,
          text: `(Email from ${payload.from})\nSubject: ${payload.subject}\n\n${payload.text}`,
        },
      ],
    };

    console.log('[EmailProcessor] Invoking Agent...');
    const agentResponse = await agentService.process(processedMessage);

    // 4. Handle Agent Response
    if (agentResponse.error) {
      console.log('[EmailProcessor] Agent could not extract transaction');
      // Optional: Reply to email saying we couldn't understand
      await this.replyToEmail(
        payload.from,
        payload.subject,
        `
        Hi there,
        
        I received your email but couldn't identify a clear expense or payment.
        
        Agent request: ${agentResponse.message}
        
        Best,
        SplitAgent
      `,
      );
      return;
    }

    // 5. Store Pending Transaction
    const pendingId = pendingTransactionStore.add({
      chatId, // Telegram Chat ID for notification
      messageId: 0, // No Telegram message ID associated directly
      provider: 'email',
      providerUserId: payload.from,
      transaction: agentResponse,
      userId: undefined, // We don't have a mapped user ID yet
      source: 'email',
      emailReplyTo: payload.from,
      emailSubject: payload.subject,
    });

    // 6. Notify Telegram Group
    const text = [
      '📧 *New Email Request*',
      `From: ${payload.from}`,
      `Subject: ${payload.subject}`,
      '',
      'I found a transaction:',
      `• Item: ${agentResponse.item_description || 'N/A'}`,
      `• Amount: ${agentResponse.amount} ${agentResponse.currency || ''}`,
      '',
      'Do you want to confirm this expense?',
    ].join('\n');

    const buttons = [
      [
        { text: '✅ Confirm Expense', callback_data: `confirm:${pendingId}` },
        { text: '❌ Reject', callback_data: `cancel:${pendingId}` },
      ],
    ];

    await sendMessageWithButtons(chatId, text, buttons);

    // 7. Acknowledge receipt to sender
    await this.replyToEmail(
      payload.from,
      payload.subject,
      `
      Hi there,
      
      I've received your email and identified a transaction:
      ${agentResponse.item_description} - ${agentResponse.amount} ${agentResponse.currency || ''}
      
      I've asked the Telegram group ("${group.title || 'Unknown Group'}") to confirm it.
      
      Best,
      SplitAgent
    `,
    );
  }

  /**
   * Reply to an email address
   */
  async replyToEmail(to: string, originalSubject: string, text: string) {
    try {
      if (!process.env.RESEND_API_KEY) {
        console.warn('[EmailProcessor] RESEND_API_KEY missing, skipping reply');
        return;
      }

      const subject = originalSubject.startsWith('Re:')
        ? originalSubject
        : `Re: ${originalSubject}`;

      await resend.emails.send({
        from: 'SplitAgent <agent@brorlandi.xyz>',
        to,
        subject,
        text,
      });
      console.log(`[EmailProcessor] Reply sent to ${to}`);
    } catch (error) {
      console.error('[EmailProcessor] Failed to reply to email:', error);
    }
  }
}

export const emailProcessorService = new EmailProcessorService();
