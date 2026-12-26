export type AppErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'invalid-invitation'
  | 'invalid-recovery'
  | 'room-full'
  | 'name-taken'
  | 'wrong-state'
  | 'not-ready'
  | 'command-reused'
  | 'too-many-invitations'
  | 'stale-phase'
  | 'too-many-reports';

/** An expected refusal. Its message is safe to show to the player. */
export class AppError extends Error {
  readonly code: AppErrorCode;

  constructor(code: AppErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}
