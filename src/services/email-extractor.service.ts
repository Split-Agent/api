import { z } from 'zod';
import { ChatOpenAI } from '@langchain/openai';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';

/**
 * Schema for email extraction response
 */
const EmailExtractionSchema = z.object({
  found: z.boolean().describe('Whether an email was found in the message'),
  email: z
    .string()
    .nullable()
    .describe('The extracted email address, or null if not found'),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe('Confidence level of the extraction'),
});

/**
 * Schema for PIX key extraction response
 */
const PixKeyExtractionSchema = z.object({
  found: z.boolean().describe('Whether a PIX key was found in the message'),
  pixKey: z
    .string()
    .nullable()
    .describe('The extracted PIX key, or null if not found'),
  type: z
    .enum(['cpf', 'cnpj', 'email', 'phone', 'random'])
    .nullable()
    .describe('Type of PIX key'),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe('Confidence level of the extraction'),
});

export type EmailExtraction = z.infer<typeof EmailExtractionSchema>;
export type PixKeyExtraction = z.infer<typeof PixKeyExtractionSchema>;

const EMAIL_SYSTEM_PROMPT = `You extract email addresses from user messages. The user is responding to a question asking for their email.

You MUST respond with ONLY a valid JSON object in this exact format:
{"found": true, "email": "user@example.com", "confidence": 0.9}
or
{"found": false, "email": null, "confidence": 0}

Examples of user input and your response:
- "my email is john@gmail.com" → {"found": true, "email": "john@gmail.com", "confidence": 0.95}
- "john@gmail.com" → {"found": true, "email": "john@gmail.com", "confidence": 1.0}
- "use contact@company.com.br please" → {"found": true, "email": "contact@company.com.br", "confidence": 0.9}
- "I don't have email" → {"found": false, "email": null, "confidence": 0.9}
- "I'll send later" → {"found": false, "email": null, "confidence": 0.8}
- "hi" → {"found": false, "email": null, "confidence": 1.0}

IMPORTANT: Respond with ONLY the JSON object, no other text.`;

const PIX_SYSTEM_PROMPT = `You extract PIX keys (Brazilian payment system) from user messages. The user is responding to a question asking for their PIX key.

PIX key types:
- CPF: 11 digits (e.g., 12345678901 or 123.456.789-01)
- CNPJ: 14 digits
- Email: email format
- Phone: Brazilian phone number
- Random: 32 character alphanumeric (EVP key)

You MUST respond with ONLY a valid JSON object in this exact format:
{"found": true, "pixKey": "12345678901", "type": "cpf", "confidence": 0.9}
or
{"found": false, "pixKey": null, "type": null, "confidence": 0}

Normalize the key: Remove dots, dashes, slashes from CPF/CNPJ. Keep emails as-is.

Examples:
- "my pix is 11999998888" → {"found": true, "pixKey": "+5511999998888", "type": "phone", "confidence": 0.9}
- "cpf 123.456.789-01" → {"found": true, "pixKey": "12345678901", "type": "cpf", "confidence": 0.95}
- "email@test.com" → {"found": true, "pixKey": "email@test.com", "type": "email", "confidence": 0.9}

IMPORTANT: Respond with ONLY the JSON object, no other text.`;

class EmailExtractorService {
  private llm: ChatOpenAI | null = null;

  private getLLM(): ChatOpenAI {
    if (!this.llm) {
      const apiKey = process.env.OPENROUTER_API_KEY;
      if (!apiKey) {
        throw new Error('OPENROUTER_API_KEY environment variable is not set');
      }

      this.llm = new ChatOpenAI({
        model: 'anthropic/claude-sonnet-4',
        temperature: 0, // Zero temperature for deterministic JSON output
        apiKey: apiKey,
        configuration: {
          baseURL: 'https://openrouter.ai/api/v1',
        },
      });
    }
    return this.llm;
  }

  /**
   * Extract email from a user message
   */
  async extractEmail(message: string): Promise<EmailExtraction> {
    try {
      const llm = this.getLLM();

      const response = await llm.invoke([
        new SystemMessage(EMAIL_SYSTEM_PROMPT),
        new HumanMessage(message),
      ]);

      const text =
        typeof response.content === 'string'
          ? response.content
          : JSON.stringify(response.content);

      console.log('[EmailExtractor] Raw response:', text);

      // Try to parse the JSON from the response
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        console.log('[EmailExtractor] No JSON found in response');
        return { found: false, email: null, confidence: 0 };
      }

      const parsed = JSON.parse(jsonMatch[0]);
      const result = EmailExtractionSchema.parse(parsed);

      console.log('[EmailExtractor] Email extraction result:', result);
      return result;
    } catch (error) {
      console.error('[EmailExtractor] Error extracting email:', error);
      return {
        found: false,
        email: null,
        confidence: 0,
      };
    }
  }

  /**
   * Extract PIX key from a user message
   */
  async extractPixKey(message: string): Promise<PixKeyExtraction> {
    try {
      const llm = this.getLLM();

      const response = await llm.invoke([
        new SystemMessage(PIX_SYSTEM_PROMPT),
        new HumanMessage(message),
      ]);

      const text =
        typeof response.content === 'string'
          ? response.content
          : JSON.stringify(response.content);

      console.log('[EmailExtractor] Raw response:', text);

      // Try to parse the JSON from the response
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        console.log('[EmailExtractor] No JSON found in response');
        return { found: false, pixKey: null, type: null, confidence: 0 };
      }

      const parsed = JSON.parse(jsonMatch[0]);
      const result = PixKeyExtractionSchema.parse(parsed);

      console.log('[EmailExtractor] PIX extraction result:', result);
      return result;
    } catch (error) {
      console.error('[EmailExtractor] Error extracting PIX key:', error);
      return {
        found: false,
        pixKey: null,
        type: null,
        confidence: 0,
      };
    }
  }
}

export const emailExtractorService = new EmailExtractorService();
