/** The public explanation of the game. It states the rules and never a real match's contents. */
import { Mark } from '../../components/Mark.js';
import { SealedCoin } from '../../components/SealedCoin.js';
import { Dossiers } from './Dossiers.js';
import { RoundTable } from './RoundTable.js';

export function HowItWorks({ onStart }: { onStart(): void }) {
  return (
    <div id="how" className="how">
      <div className="mx-auto max-w-5xl space-y-24 px-4 py-20">
        <header className="max-w-2xl">
          <h2 className="text-6xl sm:text-7xl">How a match works</h2>
          <p className="mt-4 text-xl">
            A research crew is stranded and the night ferry can take one of three routes. Five of you, on your
            own phones or computers, in one room or on a call. Four rounds, about 15 minutes.
          </p>
        </header>

        <RoundTable />
        <Dossiers />

        <section aria-labelledby="winning-title" className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <div>
            <h3 id="winning-title" className="text-5xl">
              Who wins
            </h3>
            <p className="mt-3 text-lg">
              The team needs three safe crossings out of four to bring the research crew home. Your own score is
              the share of points you could have earned.
            </p>
            <dl className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="paper p-5">
                <dt className="font-display text-3xl font-black">While you are loyal</dt>
                <dd className="mt-1 font-typed">1 point for every safe route.</dd>
              </div>
              <div className="paper p-5">
                <dt className="font-display text-3xl font-black text-stamp">While you are the insider</dt>
                <dd className="mt-1 font-typed">2 points for every route that fails.</dd>
              </div>
            </dl>
            <p className="mt-4 text-haze">
              The debrief then opens everything: both insiders, every vote count and the routes that were safe.
              Need more time to think? Choose No time limits when you create the room.
            </p>
          </div>
          <SealedCoin />
        </section>

        <div className="flex flex-col items-center gap-5 text-center">
          <Mark size={88} />
          <p className="font-display text-4xl font-black">Find four people you think you know.</p>
          <button type="button" className="button" onClick={onStart}>
            Start a room
          </button>
        </div>
      </div>
    </div>
  );
}
