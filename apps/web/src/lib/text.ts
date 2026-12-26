/** Player-facing words. */
import type { Allegiance, Job, Phase, Report, Route } from '@inside-man/contracts';

export const JOB_NAMES: Record<Job, string> = {
  communications: 'Communications',
  intelligence: 'Intelligence',
  systems: 'Systems',
  navigation: 'Navigation',
  commander: 'Commander',
};

/** For the crew tokens, which are narrow on phones. */
export const JOB_SHORT: Record<Job, string> = {
  communications: 'Comms',
  intelligence: 'Intel',
  systems: 'Systems',
  navigation: 'Navigator',
  commander: 'Command',
};

export const JOB_DUTIES: Record<Job, string> = {
  communications: 'You hear the radio prefix on each route.',
  intelligence: 'You know which prefixes are valid right now.',
  systems: 'You know the energy available and what each route costs.',
  navigation: 'You know the travel times and the time limit.',
  commander: 'You hold the mission orders and the tie rule.',
};

export const PHASE_NAMES: Record<Phase, string> = {
  briefing: 'Briefing',
  discussion: 'Discussion',
  ballot: 'Vote',
  result: 'Result',
  handoff: 'Handoff',
  ended: 'Debrief',
};

export const ALLEGIANCE_TEXT: Record<Allegiance, { title: string; detail: string }> = {
  loyal: {
    title: 'You are loyal',
    detail: 'Get the crew out. You score 1 point for each correct route.',
  },
  insider: {
    title: 'You are the insider',
    detail: 'Mislead the others. You score 2 points each time they pick a wrong route.',
  },
};

export const ROUTE_STYLES: Record<Route, { text: string; bg: string; border: string }> = {
  Amber: { text: 'text-amber', bg: 'bg-amber', border: 'border-amber' },
  Blue: { text: 'text-blue', bg: 'bg-blue', border: 'border-blue' },
  Cedar: { text: 'text-cedar', bg: 'bg-cedar', border: 'border-cedar' },
};

export const REJECTIONS = {
  'invalid-prefix': 'prefix not valid',
  'over-budget': 'over budget',
  'too-slow': 'too slow',
} as const;

export function describeReport(report: Report): string {
  switch (report.kind) {
    case 'radio':
      return `${report.route} radio prefix is ${report.prefix}`;
    case 'validity':
      return `Prefix ${report.prefix} is ${report.valid ? 'valid' : 'not valid'}`;
    case 'cost':
      return `${report.route} costs ${report.value} energy`;
    case 'time':
      return `${report.route} takes ${report.value} minutes`;
    case 'budget':
      return `The spendable budget is ${report.value}`;
    case 'limit':
      return `The time limit is ${report.value} minutes`;
  }
}
