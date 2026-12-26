import { describe, expect, it } from 'vitest';
import {
  buildCard,
  EngineError,
  JOBS,
  NIGHT_FERRY_VARIANTS,
  ROUND_BRIEFINGS,
  solveRound,
  VARIANT_IDS,
  type EvidenceCard,
} from '../src/index.js';

const card = <J extends EvidenceCard['job']>(variant: 'A' | 'B' | 'C', round: number, job: J) =>
  buildCard(NIGHT_FERRY_VARIANTS[variant], round, job) as Extract<EvidenceCard, { job: J }>;

describe('evidence cards', () => {
  it('give each job only its own fields', () => {
    const fields = JOBS.map((job) => Object.keys(card('A', 1, job)).sort());
    expect(fields).toEqual([
      ['job', 'messages'],
      ['job', 'validPrefixes', 'window'],
      ['costs', 'energy', 'job', 'reserve'],
      ['job', 'limit', 'routes'],
      ['constraints', 'job', 'objective', 'tiePriority'],
    ]);
    expect(JSON.stringify(card('A', 1, 'commander'))).not.toMatch(/\d/);
  });

  it('together hold exactly enough to find the one correct route, in every variant and round', () => {
    for (const variant of VARIANT_IDS) {
      const mission = NIGHT_FERRY_VARIANTS[variant];
      mission.rounds.forEach((round, index) => {
        const number = index + 1;
        const radio = card(variant, number, 'communications').messages;
        const { validPrefixes } = card(variant, number, 'intelligence');
        const systems = card(variant, number, 'systems');
        const travel = card(variant, number, 'navigation');
        const qualifying = radio.filter(
          (message, i) =>
            validPrefixes.includes(message.prefix) &&
            systems.costs[i]!.cost <= systems.energy - systems.reserve &&
            travel.routes[i]!.minutes <= travel.limit,
        );
        const solution = solveRound(round, mission.priority);
        expect(solution).toEqual({ status: 'solved', route: qualifying[0]!.route });
        expect(qualifying).toHaveLength(1);
      });
    }
  });

  it('times every radio message inside its window', () => {
    for (const { window, receivedAt } of ROUND_BRIEFINGS) {
      const [from, to] = window.split(' to ') as [string, string];
      for (const time of receivedAt) expect(time >= from && time <= to).toBe(true);
    }
  });

  it('refuses a round that does not exist', () => {
    expect(() => card('A', 5, 'navigation')).toThrow(EngineError);
  });
});
