import { Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Route, Routes } from 'react-router';
import { Message } from './components/ui.js';
import { unlockSound } from './lib/sound.js';
import { Home } from './screens/Home.js';
import { Join } from './screens/Join.js';
import { Rejoin } from './screens/Rejoin.js';
import { Room } from './screens/Room.js';
import { TEXT_SIZES, useSettings } from './state/settings.js';

function Preferences() {
  const [open, setOpen] = useState(false);
  const { sound, textSize, setSound, setTextSize } = useSettings();
  return (
    <div className="relative">
      <button
        type="button"
        className="button button-quiet"
        aria-expanded={open}
        aria-controls="preferences"
        onClick={() => setOpen(!open)}
      >
        <Settings aria-hidden size={18} />
        <span className="sr-only">Sound and text settings</span>
      </button>
      {open && (
        <div id="preferences" className="absolute right-0 z-10 mt-2 w-56 space-y-4 border border-rail bg-deck p-4">
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={sound} onChange={(event) => setSound(event.target.checked)} />
            Sound
          </label>
          <fieldset>
            <legend className="mb-1 text-haze">Text size</legend>
            {TEXT_SIZES.map((size) => (
              <label key={size} className="flex items-center gap-3 capitalize">
                <input type="radio" name="text-size" checked={textSize === size} onChange={() => setTextSize(size)} />
                {size}
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  );
}

export function App() {
  const textSize = useSettings((state) => state.textSize);
  useEffect(() => {
    document.documentElement.dataset.textSize = textSize;
  }, [textSize]);
  useEffect(() => {
    for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, unlockSound);
    return () => {
      for (const type of ['pointerdown', 'keydown'] as const) window.removeEventListener(type, unlockSound);
    };
  }, []);

  return (
    <>
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <Link to="/" className="font-display text-2xl font-extrabold">
          Inside Man
        </Link>
        <Preferences />
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/join/:roomId" element={<Join />} />
          <Route path="/rejoin/:roomId" element={<Rejoin />} />
          <Route path="/room/:roomId" element={<Room />} />
          <Route
            path="*"
            element={
              <Message title="Nothing here">
                <Link to="/" className="underline">
                  Go to the start page
                </Link>
              </Message>
            }
          />
        </Routes>
      </main>
    </>
  );
}
