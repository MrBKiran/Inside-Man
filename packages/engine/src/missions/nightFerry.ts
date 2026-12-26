/**
 * Canonical Night Ferry fixture. SERVER ONLY: this determines the answer key.
 * Answers are never stored; the solver derives them from these constraints.
 */
import type { Mission } from '../domain/types.js';

export const NIGHT_FERRY: Mission = {
  name: 'Night ferry',
  priority: ['Amber', 'Blue', 'Cedar'],
  rounds: [
    {
      prefixes: ['K', 'M', 'M'],
      valid: ['M'],
      costs: [6, 8, 7],
      budget: 7,
      minutes: [8, 9, 11],
      limit: 11,
      power: { energy: 9, reserve: 2 },
    },
    {
      prefixes: ['K', 'M', 'M'],
      valid: ['K', 'M'],
      costs: [6, 8, 7],
      budget: 7,
      minutes: [8, 9, 11],
      limit: 9,
      power: { energy: 9, reserve: 2 },
    },
    {
      prefixes: ['K', 'M', 'M'],
      valid: ['K', 'M'],
      costs: [8, 6, 7],
      budget: 7,
      minutes: [6, 8, 10],
      limit: 9,
      power: { energy: 9, reserve: 2 },
    },
    {
      prefixes: ['M', 'K', 'K'],
      valid: ['K'],
      costs: [5, 8, 6],
      budget: 7,
      minutes: [6, 8, 10],
      limit: 12,
      power: { energy: 9, reserve: 2 },
    },
  ],
};
