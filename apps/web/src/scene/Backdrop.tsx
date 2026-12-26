/**
 * Draws the sea behind every screen with one WebGL triangle. It renders below screen resolution at
 * 30 frames a second to spare phone batteries, stops while the tab is hidden, and holds still for
 * people who prefer reduced motion. Without WebGL the CSS gradient underneath remains.
 */
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { FRAGMENT, VERTEX } from './shader.js';
import { routeIndex, useScene, type Mood } from './store.js';

interface Look {
  storm: number;
  dawn: number;
  dark: number;
  tint: [number, number, number];
  lamps: number;
}

const LOOKS: Record<Mood, Look> = {
  calm: { storm: 0, dawn: 0, dark: 0, tint: [0, 0, 0], lamps: 1 },
  tense: { storm: 0.25, dawn: 0, dark: 0, tint: [0.05, 0.02, 0.1], lamps: 1 },
  urgent: { storm: 0.55, dawn: 0, dark: 0, tint: [0.75, 0.08, 0.03], lamps: 1.1 },
  success: { storm: 0, dawn: 0.22, dark: 0, tint: [0.05, 0.35, 0.2], lamps: 0.45 },
  failure: { storm: 0.9, dawn: 0, dark: 0, tint: [0.7, 0.06, 0.02], lamps: 0.25 },
  blackout: { storm: 0.15, dawn: 0, dark: 0.75, tint: [0, 0, 0], lamps: 0.5 },
  dawn: { storm: 0, dawn: 1, dark: 0, tint: [0, 0, 0], lamps: 0.6 },
  storm: { storm: 1, dawn: 0, dark: 0.15, tint: [0.45, 0.04, 0.02], lamps: 0.3 },
};

function compile(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  console.warn('Sea backdrop unavailable:', gl.getProgramInfoLog(program));
  return null;
}

export function Backdrop() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const home = useLocation().pathname === '/';
  /** The horizon sits low on the start page, where the sea is the picture, and high in play. */
  const horizon = useRef(0);
  horizon.current = home ? 0.5 : 0.82;
  const redraw = useRef<() => void>(() => {});

  useEffect(() => redraw.current(), [home]);

  useEffect(() => {
    const element = canvas.current!;
    const gl = element.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    const program = compile(gl);
    if (!program) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const at = Object.fromEntries(
      ['size', 'time', 'horizon', 'storm', 'dawn', 'dark', 'tint', 'flare'].map((n) => [n, uniform(n)]),
    );

    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const now: Look & { horizon: number; flare: number[] } = {
      ...LOOKS.calm,
      tint: [0, 0, 0],
      horizon: horizon.current,
      flare: [1, 1, 1],
    };
    let frame = 0;
    let last = 0;

    function draw(stamp: number): void {
      const { mood, route } = useScene.getState();
      const look = LOOKS[mood];
      // Ease towards the new mood; reduced motion jumps straight there.
      const step = still.matches ? 1 : 0.05;
      const ease = (from: number, to: number) => from + (to - from) * step;
      now.storm = ease(now.storm, look.storm);
      now.dawn = ease(now.dawn, look.dawn);
      now.dark = ease(now.dark, look.dark);
      now.horizon = ease(now.horizon, horizon.current);
      now.tint = now.tint.map((value, i) => ease(value, look.tint[i]!)) as Look['tint'];
      now.flare = now.flare.map((value, i) => {
        const chosen = routeIndex(route);
        return ease(value, chosen < 0 ? look.lamps : i === chosen ? 2.4 : 0.15);
      });

      const scale = Math.min(window.devicePixelRatio, 2) * 0.6;
      const width = Math.round(element.clientWidth * scale);
      const height = Math.round(element.clientHeight * scale);
      if (element.width !== width || element.height !== height) {
        element.width = width;
        element.height = height;
        gl!.viewport(0, 0, width, height);
      }
      gl!.uniform2f(at.size!, width, height);
      gl!.uniform1f(at.time!, still.matches ? 12 : (stamp / 1000) % 3600);
      gl!.uniform1f(at.horizon!, now.horizon);
      gl!.uniform1f(at.storm!, now.storm);
      gl!.uniform1f(at.dawn!, now.dawn);
      gl!.uniform1f(at.dark!, now.dark);
      gl!.uniform3fv(at.tint!, now.tint);
      gl!.uniform3fv(at.flare!, now.flare);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    }

    function loop(stamp: number): void {
      frame = requestAnimationFrame(loop);
      if (stamp - last < 32) return;
      last = stamp;
      draw(stamp);
    }
    function restart(): void {
      cancelAnimationFrame(frame);
      if (still.matches) draw(0);
      else frame = requestAnimationFrame(loop);
    }
    redraw.current = restart;
    restart();
    const unsubscribe = useScene.subscribe(restart);
    window.addEventListener('resize', restart);
    still.addEventListener('change', restart);
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
      window.removeEventListener('resize', restart);
      still.removeEventListener('change', restart);
    };
  }, []);

  return <canvas ref={canvas} aria-hidden className="sea" />;
}
