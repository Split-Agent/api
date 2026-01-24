import { z } from 'zod'

/**
 * Error response schema - returned when there's not enough data to fill the success schema
 */
export const ErrorResponseSchema = z.object({
  error: z.literal(true),
  description: z.string().describe('A description of what data is missing or why the request failed'),
  message_to_request_missing_context: z.string().describe('A user-friendly message asking for the missing information')
})

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>

/**
 * Placeholder success response schema
 * TODO: Replace this with your actual data schema
 */
export const SuccessResponseSchema = z.object({
  error: z.literal(false).optional(),
  // Add your custom fields here
  // Example:
  // name: z.string(),
  // amount: z.number(),
  // date: z.string(),
  data: z.record(z.string(), z.unknown()).describe('Extracted data from the message')
})

export type SuccessResponse = z.infer<typeof SuccessResponseSchema>

/**
 * Combined agent response schema
 */
export const AgentResponseSchema = z.union([
  ErrorResponseSchema,
  SuccessResponseSchema
])

export type AgentResponse = z.infer<typeof AgentResponseSchema>

/**
 * Helper to check if response is an error
 */
export function isErrorResponse(response: AgentResponse): response is ErrorResponse {
  return 'error' in response && response.error === true
}

/**
 * Helper to create an error response
 */
export function createErrorResponse(description: string, requestMessage: string): ErrorResponse {
  return {
    error: true,
    description,
    message_to_request_missing_context: requestMessage
  }
}
