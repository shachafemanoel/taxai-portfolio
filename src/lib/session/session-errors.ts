export class SessionNotFoundError extends Error {
  readonly status = 404;
  readonly code = 'SESSION_NOT_FOUND';

  constructor(message = 'Tax session not found') {
    super(message);
    this.name = 'SessionNotFoundError';
  }
}

export class SessionAccessDeniedError extends Error {
  readonly status = 403;
  readonly code = 'SESSION_ACCESS_DENIED';

  constructor(message = 'Access to tax session denied') {
    super(message);
    this.name = 'SessionAccessDeniedError';
  }
}

export class InvalidSessionTransitionError extends Error {
  readonly status = 409;
  readonly code = 'invalid_transition';

  constructor(from: string, to: string) {
    super(`Tax session cannot transition from "${from}" to "${to}"`);
    this.name = 'InvalidSessionTransitionError';
  }
}

export class SessionStatusConflictError extends Error {
  readonly status = 409;
  readonly code = 'session_status_conflict';

  constructor(currentStatus: string, expectedStatus: string) {
    super(
      `Tax session status changed concurrently: expected "${expectedStatus}" but found "${currentStatus}". Reload and retry.`,
    );
    this.name = 'SessionStatusConflictError';
  }
}

export class SessionStatusNotSupportedError extends Error {
  readonly status = 409;
  readonly code = 'SESSION_STATUS_NOT_SUPPORTED';

  constructor(message = 'Tax session status is not supported') {
    super(message);
    this.name = 'SessionStatusNotSupportedError';
  }
}
