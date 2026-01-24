import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';

/**
 * Create a LangChain ChatOpenAI instance configured for OpenRouter
 */
export function createLLM(options?: {
  modelName?: string;
  temperature?: number;
  maxTokens?: number;
}): ChatOpenAI {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY environment variable is not set');
  }

  return new ChatOpenAI({
    model: options?.modelName || 'anthropic/claude-sonnet-4.5',
    temperature: options?.temperature ?? 0.7,
    maxTokens: options?.maxTokens,
    apiKey: apiKey,
    timeout: 6000, // 6 second timeout
    configuration: {
      baseURL: 'https://openrouter.ai/api/v1',
    },
  });
}

/**
 * Create a vision-capable LLM for processing images
 */
export function createVisionLLM(): ChatOpenAI {
  return createLLM({
    modelName: 'anthropic/claude-sonnet-4.5', // Vision-capable model with structured output support
    // modelName: 'x-ai/grok-4.1-fast', // Fast model for text
    temperature: 0.3, // Lower temperature for more consistent structured output
  });
}

/**
 * Create a structured output LLM that guarantees schema compliance
 * Uses jsonSchema method which maps to OpenRouter's response_format: { type: "json_schema" }
 */
export function createStructuredLLM<T extends z.ZodType>(schema: T) {
  const llm = createVisionLLM();
  return llm.withStructuredOutput(schema, {
    name: 'agent_response',
    method: 'jsonSchema', // Use JSON schema mode - supported by OpenRouter for claude-sonnet-4.5
    strict: true,
  });
}

/**
 * Get the default LLM instance (lazy-initialized to ensure env vars are loaded)
 */
let _defaultLLM: ChatOpenAI | null = null;
export function getDefaultLLM(): ChatOpenAI {
  if (!_defaultLLM) {
    _defaultLLM = createLLM();
  }
  return _defaultLLM;
}
