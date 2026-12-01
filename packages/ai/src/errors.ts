/** Errors the gateway raises; `userMessage` is safe to show in the UI. */
export class AiError extends Error {
  constructor(
    message: string,
    readonly userMessage: string,
    readonly code: 'not_configured' | 'insufficient_credits' | 'refused' | 'invalid_output' | 'unavailable' | 'forbidden' | 'failed',
  ) {
    super(message);
    this.name = 'AiError';
  }
}

export const aiNotConfigured = (detail = 'No Anthropic credentials') =>
  new AiError(detail, 'AI isn’t set up for this environment yet. Add an Anthropic API key to enable it.', 'not_configured');

export const aiUnavailable = (detail: string) =>
  new AiError(detail, 'The AI service is busy or unreachable right now. Please try again in a moment.', 'unavailable');

export const aiRefused = (detail: string) =>
  new AiError(detail, 'The AI declined to write this content. Try rephrasing the product details.', 'refused');

export const aiInvalidOutput = (detail: string) =>
  new AiError(detail, 'The AI returned something unusable. No credits were charged. Please try again.', 'invalid_output');
