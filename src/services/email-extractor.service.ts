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

const EMAIL_SYSTEM_PROMPT = `You are an assistant that extracts email addresses from user messages.
The user is responding to a question asking for their email address.
Extract the email from their response, even if they include extra text.

Examples:
- "meu email é joao@gmail.com" → email: "joao@gmail.com"
- "joao@gmail.com" → email: "joao@gmail.com"
- "pode usar o email contato@empresa.com.br por favor" → email: "contato@empresa.com.br"
- "não tenho email" → found: false
- "depois eu mando" → found: false

Be strict about email format - it must be a valid email pattern.`;

const PIX_SYSTEM_PROMPT = `You are an assistant that extracts PIX keys from user messages.
The user is responding to a question asking for their PIX key (Brazilian payment system).
Extract the PIX key from their response, even if they include extra text.

PIX key types:
- CPF: 11 digits (e.g., 12345678901 or 123.456.789-01)
- CNPJ: 14 digits (e.g., 12345678000199 or 12.345.678/0001-99)
- Email: email format
- Phone: +55 followed by DDD + number (e.g., +5511999998888)
- Random: 32 character alphanumeric (EVP key)

Examples:
- "minha chave pix é 11999998888" → pixKey: "11999998888", type: "phone"
- "pode usar o cpf 123.456.789-01" → pixKey: "12345678901", type: "cpf"
- "meu pix é email@teste.com" → pixKey: "email@teste.com", type: "email"
- "não tenho pix" → found: false

Normalize the key:
- Remove dots, dashes, slashes from CPF/CNPJ
- For phone, if they don't include +55, add it
- Keep emails as-is`;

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
        temperature: 0.1, // Low temperature for consistent extraction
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
      const structuredLLM = llm.withStructuredOutput(EmailExtractionSchema, {
        name: 'email_extraction',
        method: 'jsonSchema',
        strict: true,
      });

      const response = await structuredLLM.invoke([
        new SystemMessage(EMAIL_SYSTEM_PROMPT),
        new HumanMessage(message),
      ]);

      console.log('[EmailExtractor] Email extraction result:', response);
      return response;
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
      const structuredLLM = llm.withStructuredOutput(PixKeyExtractionSchema, {
        name: 'pix_extraction',
        method: 'jsonSchema',
        strict: true,
      });

      const response = await structuredLLM.invoke([
        new SystemMessage(PIX_SYSTEM_PROMPT),
        new HumanMessage(message),
      ]);

      console.log('[EmailExtractor] PIX extraction result:', response);
      return response;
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
