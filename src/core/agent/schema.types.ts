import { z } from 'zod'

/**
 * Flat agent response schema - compatible with Anthropic structured outputs
 * Anthropic doesn't support anyOf/$defs/additionalProperties, so we use a flat structure
 */
export const AgentResponseSchema = z.object({
  error: z.boolean().describe('Whether the request failed or requires more information'),
  message: z.string().describe('When error=true: a user-friendly message asking for missing information. When error=false: a confirmation or summary message.'),
  
  // Intent type - determines how the transaction is processed
  intent: z.enum(['expense', 'payment']).nullable().describe('The type of transaction: "expense" for recording a purchase/expense, "payment" for recording a payment made to another person'),
  
  // Shared fields
  amount: z.number().nullable().describe('The monetary amount'),
  currency: z.string().nullable().describe('The currency code (e.g., USD, EUR, BRL)'),
  
  // Expense-specific fields
  item_description: z.string().nullable().describe('Description of the item or expense (for expense intent)'),
  category: z.string().nullable().describe('Category of the expense (for expense intent)'),
  
  // Payment-specific fields
  recipient_name: z.string().nullable().describe('Name or username of the person who received the payment (for payment intent)'),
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
    intent: null,
    amount: null,
    currency: null,
    item_description: null,
    category: null,
    recipient_name: null,
  }
}

/**
 * Helper to check if response is a payment intent
 */
export function isPaymentIntent(response: AgentResponse): boolean {
  return !response.error && response.intent === 'payment'
}

/**
 * Helper to check if response is an expense intent
 */
export function isExpenseIntent(response: AgentResponse): boolean {
  return !response.error && response.intent === 'expense'
}
