import { useState } from 'react';
import type { CommandInput, CommandReply, Send } from '../state/room.js';
import type { ClientToServerEvents } from '@inside-man/contracts';

/** Sends one command at a time and keeps the server's reason when it refuses. */
export function useCommand(send: Send) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function run<E extends keyof ClientToServerEvents>(
    event: E,
    input: CommandInput<E>,
  ): Promise<CommandReply<E>> {
    setBusy(true);
    setProblem('');
    const reply = await send(event, input);
    setBusy(false);
    if (!reply.ok) setProblem(reply.error.message);
    return reply;
  }

  return { run, busy, problem, setProblem };
}
