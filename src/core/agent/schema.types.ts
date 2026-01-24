import { z } from 'zod'

/**
 * Flat agent response schema - compatible with Anthropic structured outputs
 * Anthropic doesn't support anyOf/$defs/additionalProperties, so we use a flat structure
 */
export const AgentResponseSchema = z.object({
  error: z.boolean().describe('Whether the request failed or requires more information'),
  message: z.string().describe('When error=true: a user-friendly message asking for missing information. When error=false: a confirmation or summary message.'),
  
  // Extracted data fields - null when error=true
  // TODO: Replace these with your actual data fields
  item_description: z.string().nullable().describe('Description of the item or expense'),
  amount: z.number().nullable().describe('The monetary amount'),
  currency: z.string().nullable().describe('The currency code (e.g., USD, EUR)'),
  category: z.string().nullable().describe('Category of the expense'),
})

export type AgentResponse = z.infer<typeof AgentResponseSchema>

// Convenience types for type narrowing
export type ErrorResponse = AgentResponse & { error: true }
export type SuccessResponse = AgentResponse & { error: false }

/**
 * Helper to check if response is an error
 */
export function isErrorResponse(response: AgentResponse): response is ErrorResponse {
  return response.error === true
}

/**
 * Helper to create an error response
 */
export function createErrorResponse(description: string, requestMessage: string): AgentResponse {
  return {
    error: true,
    message: requestMessage,
    item_description: null,
    amount: null,
    currency: null,
    category: null,
  }
}
