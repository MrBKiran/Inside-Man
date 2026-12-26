/** Short synthesised cues, so the game ships no audio files. */
export type Cue = 'phase' | 'tick' | 'success' | 'failure';

const CUES: Record<Cue, readonly (readonly [frequency: number, start: number, length: number])[]> = {
  phase: [
    [196, 0, 0.35],
    [147, 0.18, 0.5],
  ],
  tick: [[880, 0, 0.06]],
  success: [
    [392, 0, 0.18],
    [523, 0.16, 0.18],
    [659, 0.32, 0.5],
  ],
  failure: [
    [220, 0, 0.3],
    [175, 0.28, 0.3],
    [131, 0.56, 0.7],
  ],
};

let context: AudioContext | null = null;

/** Browsers only allow sound after a tap or key press, so call this from one. */
export function unlockSound(): void {
  if (typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
}

export function playCue(cue: Cue): void {
  if (!context || context.state !== 'running') return;
  for (const [frequency, start, length] of CUES[cue]) {
    const at = context.currentTime + start;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = 'triangle';
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(cue === 'tick' ? 0.04 : 0.12, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(volume).connect(context.destination);
    tone.start(at);
    tone.stop(at + length);
  }
}
