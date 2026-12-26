/** The HTTP half of the API: creating, joining, inviting, leaving, rejoining and past matches. */
import type {
  ErrorBody,
  InvitationCreated,
  MatchHistory,
  RecoveryCreated,
  SeatCredentials,
} from '@inside-man/contracts';

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const UNREACHABLE = 'The server did not answer. Check that it is running, then try again.';

async function request<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? null : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new ApiError('unreachable', UNREACHABLE);
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as T | ErrorBody | null;
  if (response.ok && data !== null) return data as T;
  const error = (data as ErrorBody | null)?.error;
  throw new ApiError(error?.code ?? 'unreachable', error?.message ?? UNREACHABLE);
}

export const createRoom = (name: string, untimed: boolean) =>
  request<SeatCredentials>('POST', '/v1/rooms', { name, untimed });

export const joinRoom = (roomId: string, invitationToken: string, name: string, commandId: string) =>
  request<SeatCredentials>('POST', `/v1/rooms/${encodeURIComponent(roomId)}/join`, {
    invitationToken,
    name,
    commandId,
  });

export const createInvitation = (seat: SeatCredentials) =>
  request<InvitationCreated>('POST', `/v1/rooms/${seat.roomId}/invitations`, undefined, seat.sessionToken);

export const leaveRoom = (seat: SeatCredentials) =>
  request<void>('DELETE', `/v1/rooms/${seat.roomId}/me`, undefined, seat.sessionToken);

/** The token goes after `#`, which browsers never send to a server or put in its logs. */
export const invitationLink = (origin: string, roomId: string, token: string) =>
  `${origin}/join/${roomId}#${token}`;

export const createRecovery = (seat: SeatCredentials) =>
  request<RecoveryCreated>('POST', `/v1/rooms/${seat.roomId}/me/recovery`, undefined, seat.sessionToken);

export const recoverSeat = (roomId: string, recoveryToken: string, commandId: string) =>
  request<SeatCredentials>('POST', `/v1/rooms/${encodeURIComponent(roomId)}/recover`, {
    recoveryToken,
    commandId,
  });

export const fetchHistory = (seat: SeatCredentials) =>
  request<MatchHistory>('GET', `/v1/rooms/${seat.roomId}/history`, undefined, seat.sessionToken);

export const rejoinLink = (origin: string, roomId: string, token: string) =>
  `${origin}/rejoin/${roomId}#${token}`;
