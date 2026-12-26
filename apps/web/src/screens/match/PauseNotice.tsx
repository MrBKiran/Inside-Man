import type { LiveRoomView, MatchView } from '@inside-man/contracts';

/** Why the clock has stopped, and what happens next. */
export function PauseNotice({ view, match }: { view: LiveRoomView; match: MatchView }) {
  const missing = view.players.filter((player) => !view.connected.includes(player.seat)).map((player) => player.name);
  const text = {
    host: 'The host paused the match.',
    quorum: 'Fewer than three votes came in. This round will be replayed when the host resumes.',
    disconnect: missing.length
      ? `Waiting for ${missing.join(' and ')}. The host can resume when they are back, or carry on without them.`
      : 'Everyone is back. The host can resume.',
    restart: 'The game server restarted and nothing was lost. The host can resume once everyone is back.',
  }[match.paused!.reason];

  return (
    <p role="status" className="glass rise border-2 border-fog p-4 text-center text-lg font-bold">
      {text}
    </p>
  );
}
