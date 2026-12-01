import { Resend } from 'resend';
import { groupRepository } from '../modules/group/group.repository.js';
import { userRepository } from '../modules/user/user.repository.js';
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
  async processIncomingEmail(payload: { data: ResendWebhookPayload }) {
    const email = payload.data;

    if (!email || !email.to) {
      console.error(
        '[EmailProcessor] Invalid payload received (missing to/from):',
        JSON.stringify(payload),
      );
      return;
    }

    // Ensure 'to' is an array
    const recipients = Array.isArray(email.to) ? email.to : [email.to];

    console.log(
      `[EmailProcessor] Processing email from ${email.from} to ${recipients.join(', ')}`,
    );
    console.log('[EmailProcessor] Email keys:', Object.keys(email));
    console.log(
      '[EmailProcessor] Raw email object (truncated):',
      JSON.stringify(email).substring(0, 500),
    );

    // 1. Extract group_id from recipient email
    // Format: <group_id>@brorlandi.com (legacy <group_id>@brorlandi.xyz still accepted)
    const recipient = recipients.find(
      (toAddress) =>
        toAddress.endsWith('@brorlandi.com') ||
        toAddress.endsWith('@brorlandi.xyz'),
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
    // If text/html are missing (e.g. truncated webhook), try to fetch via API
    let emailSubject = email.subject;
    let emailText = email.text;
    let emailHtml = email.html;

    console.log(
      '[EmailProcessor] Webhook HTML:',
      emailHtml ? emailHtml.substring(0, 200) + '...' : 'N/A',
      'Length:',
      emailHtml ? emailHtml.length : 0,
    );

    // Check if we need to fetch full content (if text OR html is missing)
    // Often Resend webhooks strip the HTML but might leave some text or vice versa.
    if ((!emailText || !emailHtml) && (email as any).email_id) {
      console.log(
        `[EmailProcessor] Content missing, fetching email ${(email as any).email_id} via API...`,
      );
      try {
        // Use the correct API for inbound emails
        const fullEmail = await (resend.emails as any).receiving.get(
          (email as any).email_id,
        );
        console.log(
          '[EmailProcessor] Resend API Response:',
          JSON.stringify(fullEmail, null, 2),
        );

        if (fullEmail.data) {
          emailText = fullEmail.data.text || '';
          emailHtml = fullEmail.data.html || '';
          emailSubject = fullEmail.data.subject || emailSubject;
          console.log('[EmailProcessor] Fetched content via API.');
        } else {
          console.warn('[EmailProcessor] API returned no data for email.');
        }
      } catch (err) {
        console.error('[EmailProcessor] Failed to fetch email content:', err);
      }
    }

    const processedMessage = {
      provider: 'email' as const,
      messageId: `email-${Date.now()}`,
      raw: email,
      chat: { id: chatId, type: 'group' as const },
      user: { id: `email:${email.from}`, name: email.from }, // Virtual user for email sender
      content: [
        {
          type: 'text' as const,
          text: `(Email from ${email.from})
Subject: ${emailSubject}

--- Plain Text Content ---
${emailText || '(No plain text provided)'}

${
  emailHtml
    ? `--- HTML Content ---
${emailHtml}`
    : ''
}`,
        },
      ],
    };

    console.log('[EmailProcessor] Invoking Agent...');
    const agentResponse = await agentService.process(processedMessage);

    // 4. Handle Agent Response
    // If error=true but intent is 'expense', treat as partial extraction (Draft)
    const isPartialExpense =
      agentResponse.error && agentResponse.intent === 'expense';

    if (agentResponse.error && !isPartialExpense) {
      console.log('[EmailProcessor] Agent could not extract transaction');
      // Optional: Reply to email saying we couldn't understand
      await this.replyToEmail(
        email.from,
        email.subject,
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

    // 5. Resolve User (Sender)
    // We need a userId to create the expense.
    // Try to find user by email, or create a new user for this email sender.
    let userId: string | undefined;
    let userName = email.from;

    // Check if we have a user with this email
    const existingUser = await userRepository.findByEmail(email.from);
    if (existingUser) {
      userId = existingUser.id;
      userName = existingUser.name;
    } else {
      // Create a new user (or find by provider if we used that table for emails)
      // We'll use findOrCreate with provider='email'
      const newUser = await userRepository.findOrCreate({
        provider: 'email',
        provider_id: email.from,
        name: email.from, // Default name is email address
        username: undefined,
      });
      userId = newUser.id;
      userName = newUser.name;
    }

    // 6. Store Pending Transaction
    const pendingId = pendingTransactionStore.add({
      chatId, // Telegram Chat ID for notification
      messageId: 0, // No Telegram message ID associated directly
      provider: 'email',
      providerUserId: email.from,
      transaction: agentResponse,
      userId: userId, // Now we have a mapped user ID
      groupId: group.id, // We must provide the group ID for the expense to be created
      source: 'email',
      emailReplyTo: email.from,
      emailSubject: email.subject,
    });

    // 6. Notify Telegram Group
    const lines = [
      '📧 *New Email Request*',
      `From Email: ${email.from}`,
      `Paid by: ${userName}`,
      `Subject: ${email.subject}`,
      '',
    ];

    if (isPartialExpense) {
      lines.push('⚠️ *Ambiguous Expense Detected*');
      lines.push('I think this is an expense, but I missed the details.');
    } else {
      lines.push('I found a transaction:');
    }

    lines.push(`• Item: ${agentResponse.item_description || 'N/A'}`);
    lines.push(
      `• Amount: ${agentResponse.amount || '?'} ${agentResponse.currency || ''}`,
    );

    if (isPartialExpense) {
      lines.push('', 'Please confirm and edit the details if needed.');
    } else {
      lines.push('', 'Do you want to confirm this expense?');
    }

    const text = lines.join('\n');

    const buttons = [
      [
        { text: '✅ Confirm Expense', callback_data: `confirm:${pendingId}` },
        { text: '❌ Reject', callback_data: `cancel:${pendingId}` },
      ],
    ];

    await sendMessageWithButtons(chatId, text, buttons);

    // 7. Acknowledge receipt to sender
    await this.replyToEmail(
      email.from,
      email.subject,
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
        from: 'SplitAgent <agent@brorlandi.com>',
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
