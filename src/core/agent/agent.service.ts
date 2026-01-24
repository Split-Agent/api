import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { createStructuredLLM } from './agent.config.js';
import {
  AgentResponse,
  AgentResponseSchema,
  createErrorResponse,
} from './schema.types.js';
import { sessionStore } from '../memory/session.store.js';
import { ProcessedMessage, ProcessedContent } from '../message.types.js';

const SYSTEM_PROMPT = `You are a helpful assistant that extracts transaction data from user messages.
Your task is to analyze the user's input (which may include text, transcribed audio, or email content) and determine the intent and extract relevant information.

There are two types of transactions you need to detect:

1. EXPENSE (intent: "expense") - When someone records a purchase or expense they made.
   Examples: "I bought lunch for 25 dollars", "Paid 50 for groceries", "Got gas for 40 bucks"
   Required fields: item_description, amount, currency, category
   *Context*: For emails (especially reservations/bookings), look for "Total", "Grand Total", "Payment", or "Charge" to find the amount.

2. PAYMENT (intent: "payment") - When someone records that they paid/transferred money to another person.
   Examples: "I paid John 50 dollars", "Sent Maria 100 reais", "Transferred 25 to @username"
   Required fields: recipient_name (the person's name or @username), amount, currency

Response rules:
- First determine the intent based on whether the user is recording an expense or a payment to someone.
- Set error=false when you can extract the required data for the detected intent.
- Set error=true ONLY when you absolutely cannot determine the intent or missing critical data.
- **Improved Partial Extraction**: If you find an expense intent but cannot find the amount (e.g. reservation confirmation), still return intent="expense" and item_description, but set amount=null. Try to infer category (e.g. "Travel" for bookings).
- For amounts, extract the numeric value.
- For recipient_name in payments, extract the name as mentioned.
- Set fields to null when not applicable to the intent or when error=true.
- For expense intent: set recipient_name to null.
- For payment intent: set item_description and category to null.`;

/**
 * Build message content for the LLM from processed content
 */
function buildMessageContent(
  content: ProcessedContent[],
): Array<{
  type: 'text' | 'image_url';
  text?: string;
  image_url?: { url: string };
}> {
  const parts: Array<{
    type: 'text' | 'image_url';
    text?: string;
    image_url?: { url: string };
  }> = [];

  for (const item of content) {
    if (item.type === 'text' && item.text) {
      parts.push({
        type: 'text',
        text: item.text,
      });
    } else if (item.type === 'image' && item.base64) {
      parts.push({
        type: 'image_url',
        image_url: {
          url: `data:${item.mimeType || 'image/jpeg'};base64,${item.base64}`,
        },
      });
    }
  }

  return parts;
}

/**
 * Build a text summary of the content for conversation history
 */
function buildTextSummary(content: ProcessedContent[]): string {
  const parts: string[] = [];

  for (const item of content) {
    if (item.type === 'text' && item.text) {
      parts.push(item.text);
    } else if (item.type === 'image') {
      parts.push('[Image attached]');
    }
  }

  return parts.join('\n');
}

class AgentService {
  // Lazy-initialized structured LLM (created on first use to ensure env vars are loaded)
  private _structuredLLM: ReturnType<
    typeof createStructuredLLM<typeof AgentResponseSchema>
  > | null = null;

  private get structuredLLM() {
    if (!this._structuredLLM) {
      this._structuredLLM = createStructuredLLM(AgentResponseSchema);
    }
    return this._structuredLLM;
  }

  /**
   * Process a message and return a structured response
   * Uses LangChain's withStructuredOutput for guaranteed schema compliance
   */
  async process(message: ProcessedMessage): Promise<AgentResponse> {
    const chatId = message.chat.id;

    try {
      // Get conversation history
      const history = sessionStore.getHistory(chatId);
      console.log('History:', history);

      // Build the message content
      const messageContent = buildMessageContent(message.content);
      console.log('Message content:', messageContent);

      if (messageContent.length === 0) {
        return createErrorResponse(
          'No processable content in message',
          "I couldn't find any content to process. Please send text, an image, or a voice message.",
        );
      }

      // Create the human message with multimodal content
      const humanMessage = new HumanMessage({
        content: messageContent,
      });

      // Build messages array with history
      const messages = [
        new SystemMessage(SYSTEM_PROMPT),
        ...history,
        humanMessage,
      ];

      // Call the structured LLM - response is automatically validated against schema
      console.log('Invoking structured LLM...');
      const rawResponse = await this.structuredLLM.invoke(messages);
      console.log('Raw response:', rawResponse);

      // Parse through Zod to ensure type safety (withStructuredOutput already validates,
      // but this gives us the proper TypeScript type)
      const structuredResponse = AgentResponseSchema.parse(rawResponse);

      // Update conversation history with a summary
      const textSummary = buildTextSummary(message.content);
      sessionStore.addHumanMessage(chatId, textSummary);
      sessionStore.addAIMessage(chatId, JSON.stringify(structuredResponse));

      return structuredResponse;
    } catch (error) {
      console.error('Agent processing error:', error);
      return createErrorResponse(
        `Processing error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        'I encountered an error while processing your request. Please try again.',
      );
    }
  }
}

// Export singleton instance
export const agentService = new AgentService();
