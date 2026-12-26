/** What the sea behind the page is doing. Screens set it; the backdrop only draws it. */
import { create } from 'zustand';
import { ROUTES, type Route } from '@inside-man/contracts';

export type Mood = 'calm' | 'tense' | 'urgent' | 'success' | 'failure' | 'blackout' | 'dawn' | 'storm';

interface Scene {
  readonly mood: Mood;
  /** The route whose lamp flares, if any. */
  readonly route: Route | null;
  set(mood: Mood, route?: Route | null): void;
}

export const useScene = create<Scene>((set) => ({
  mood: 'calm',
  route: null,
  set: (mood, route = null) => set({ mood, route }),
}));

export const routeIndex = (route: Route | null): number => (route ? ROUTES.indexOf(route) : -1);
