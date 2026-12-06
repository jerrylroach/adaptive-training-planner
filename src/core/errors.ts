export type PlannerErrorCode =
  | 'invalid_date'
  | 'invalid_profile'
  | 'invalid_event'
  | 'not_found'
  | 'invalid_action';

/** Domain error; the HTTP layer maps `code` to a status. */
export class PlannerError extends Error {
  constructor(
    public readonly code: PlannerErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'PlannerError';
  }
}
