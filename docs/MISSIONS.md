# Night Ferry answers (spoilers)

Tie order in every variant: Amber, Blue, Cedar. A route qualifies when its prefix is valid, its cost is at most the budget and its time is at most the limit. `test/variants.test.ts` checks each row.

## Variant A (canonical fixture)

| Round | Answer | Amber | Blue | Cedar |
| --- | --- | --- | --- | --- |
| 1 | Cedar | prefix K invalid | 8 > budget 7 | qualifies, 11 = limit |
| 2 | Amber | qualifies | 8 > budget 7 | 11 > limit 9 |
| 3 | Blue | 8 > budget 7 | qualifies | 10 > limit 9 |
| 4 | Cedar | prefix M invalid | 8 > budget 7 | qualifies |

## Variant B (route data rotated)

Amber's clues move to Blue, Blue's to Cedar, Cedar's to Amber. Budgets, limits, valid prefixes and tie order are unchanged, so every answer moves one label.

| Round | Answer | Amber | Blue | Cedar |
| --- | --- | --- | --- | --- |
| 1 | Amber | qualifies, 11 = limit | prefix K invalid | 8 > budget 7 |
| 2 | Blue | 11 > limit 9 | qualifies | 8 > budget 7 |
| 3 | Cedar | 10 > limit 9 | 8 > budget 7 | qualifies |
| 4 | Amber | qualifies | prefix M invalid | 8 > budget 7 |

## Variant C (round 1 retuned)

Round 1 has budget 8 (energy 10, reserve 2) and limit 10. Rounds 2-4 match variant A.

| Round | Answer | Amber | Blue | Cedar |
| --- | --- | --- | --- | --- |
| 1 | Blue | prefix K invalid | qualifies, cost 8 = budget | 11 > limit 10 |
| 2 | Amber | qualifies | 8 > budget 7 | 11 > limit 9 |
| 3 | Blue | 8 > budget 7 | qualifies | 10 > limit 9 |
| 4 | Cedar | prefix M invalid | 8 > budget 7 | qualifies |
