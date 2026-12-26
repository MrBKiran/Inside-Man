export type EngineErrorCode =
  | 'invalid-mission'
  | 'invalid-random'
  | 'invalid-seats'
  | 'invalid-ballot'
  | 'illegal-transition';

/** A broken rule or programming error. Player mistakes are returned as results instead. */
export class EngineError extends Error {
  readonly code: EngineErrorCode;

  constructor(code: EngineErrorCode, message: string) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
  }
}
