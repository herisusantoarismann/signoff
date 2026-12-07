/**
 * Standardized domain policy error thrown by revision-policy and contract-quota guards
 * so route handlers map it deterministically to HTTP status codes via handleApiError().
 */
export class PolicyError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 409
  ) {
    super(message);
    this.name = "PolicyError";
  }
}
