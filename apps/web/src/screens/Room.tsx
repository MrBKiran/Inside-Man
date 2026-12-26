import type { LiveRoomView, SeatCredentials } from '@inside-man/contracts';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useStore } from 'zustand';
import { Loader } from '../components/Loader.js';
import { Message } from '../components/ui.js';
import { findSeat } from '../lib/session.js';
import { connectRoom, type RoomConnection } from '../state/room.js';
import { Lobby } from './Lobby.js';
import { PastMatches } from './PastMatches.js';
import { SeatLink } from './SeatLink.js';
import { Debrief } from './match/Debrief.js';
import { Match } from './match/Match.js';
import { Rematch } from './match/Rematch.js';
import { useCues } from './match/useCues.js';

const startPage = (
  <Link to="/" className="button">
    Go to the start page
  </Link>
);

export function Room() {
  const { roomId = '' } = useParams();
  // Another room is another seat and another connection.
  return <RoomFor key={roomId} roomId={roomId} />;
}

function RoomFor({ roomId }: { roomId: string }) {
  const [seat] = useState(() => findSeat(roomId));
  const [connection, setConnection] = useState<RoomConnection | null>(null);

  useEffect(() => {
    if (!seat) return;
    const opened = connectRoom(seat);
    setConnection(opened);
    return () => opened.close();
  }, [seat]);

  if (!seat) {
    return (
      <Message title="No seat on this device">
        <p>Open your rejoin link or an invitation link to this room.</p>
        {startPage}
      </Message>
    );
  }
  return connection ? <Seated seat={seat} connection={connection} /> : null;
}

/** True once this player takes over as host, so the change does not pass unnoticed. */
function useBecameHost(view: LiveRoomView | null): boolean {
  const host = view?.players.find((player) => player.seat === view.seat)?.host;
  const previous = useRef(host);
  const [became, setBecame] = useState(false);
  useEffect(() => {
    if (previous.current === false && host) setBecame(true);
    if (host !== undefined) previous.current = host;
  }, [host]);
  return became && host === true;
}

function Seated({ seat, connection }: { seat: SeatCredentials; connection: RoomConnection }) {
  const { view, link, offset } = useStore(connection.store);
  useCues(view, offset);
  const becameHost = useBecameHost(view);

  if (link === 'signed-out') {
    return (
      <Message title="You're signed out of this seat">
        <p>You left the room, the seat was taken over by a newer sign-in, or the room has expired.</p>
        {startPage}
      </Message>
    );
  }
  if (!view) {
    return (
      <Message title="Boarding…">
        <Loader />
        <p role="status">
          {link === 'reconnecting' ? 'The server is not answering. Still trying.' : 'Connecting to your room.'}
        </p>
      </Message>
    );
  }

  const offline = link !== 'live';
  return (
    <>
      {offline && (
        <p role="status" className="bg-flare px-4 py-2 text-center font-bold text-ink">
          Connection lost. Reconnecting…
        </p>
      )}
      {becameHost && (
        <p role="status" className="glass announce mx-auto mb-3 w-fit px-5 py-2 text-center font-bold">
          You are the host now.
        </p>
      )}
      {view.status === 'closed' ? (
        <Message title="This room is closed">{startPage}</Message>
      ) : !view.match ? (
        <>
          <Lobby view={view} seat={seat} send={connection.send} offline={offline} />
          <PastMatches seat={seat} />
        </>
      ) : view.match.debrief ? (
        <Debrief view={view} debrief={view.match.debrief}>
          <Rematch view={view} send={connection.send} offline={offline} />
        </Debrief>
      ) : (
        <Match view={view} match={view.match} offset={offset} send={connection.send} offline={offline} />
      )}
      {view.status !== 'closed' && <SeatLink seat={seat} />}
    </>
  );
}
