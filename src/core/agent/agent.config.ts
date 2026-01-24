import { ChatOpenAI } from '@langchain/openai'
import { z } from 'zod'

/**
 * Create a LangChain ChatOpenAI instance configured for OpenRouter
 */
export function createLLM(options?: {
  modelName?: string
  temperature?: number
  maxTokens?: number
}): ChatOpenAI {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY environment variable is not set')
  }

  return new ChatOpenAI({
    modelName: options?.modelName || 'anthropic/claude-sonnet-4',
    temperature: options?.temperature ?? 0.7,
    maxTokens: options?.maxTokens,
    openAIApiKey: apiKey,
    configuration: {
      baseURL: 'https://openrouter.ai/api/v1'
    }
  })
}

/**
 * Create a vision-capable LLM for processing images
 */
export function createVisionLLM(): ChatOpenAI {
  return createLLM({
    modelName: 'anthropic/claude-sonnet-4', // Vision-capable model
    temperature: 0.3 // Lower temperature for more consistent structured output
  })
}

/**
 * Create a structured output LLM that guarantees schema compliance
 * Uses native structured output when supported by the provider
 */
export function createStructuredLLM<T extends z.ZodType>(schema: T) {
  const llm = createVisionLLM()
  return llm.withStructuredOutput(schema, {
    name: 'agent_response',
    strict: true // Enforce strict schema compliance
  })
}

/**
 * Default LLM instance
 */
export const defaultLLM = createLLM()
