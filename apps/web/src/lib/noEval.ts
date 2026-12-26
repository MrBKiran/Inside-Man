/**
 * Zod probes whether it may compile validators with `new Function`. The content security policy
 * forbids that, so tell it not to try: the probe alone is reported as a violation.
 */
import { config } from 'zod';

config({ jitless: true });
