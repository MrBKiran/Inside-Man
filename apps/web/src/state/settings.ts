/** Device preferences, kept between visits. */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const TEXT_SIZES = ['normal', 'large', 'largest'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

interface Settings {
  readonly sound: boolean;
  readonly textSize: TextSize;
  setSound(sound: boolean): void;
  setTextSize(textSize: TextSize): void;
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      sound: true,
      textSize: 'normal',
      setSound: (sound) => set({ sound }),
      setTextSize: (textSize) => set({ textSize }),
    }),
    { name: 'inside-man:settings' },
  ),
);
