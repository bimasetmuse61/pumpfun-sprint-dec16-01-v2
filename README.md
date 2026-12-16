# pumpfun-sprint-dec16-01-v2 — "Second Wave v2"

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/bimasetmuse61/pumpfun-sprint-dec16-01-v2/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/bimasetmuse61/pumpfun-sprint-dec16-01-v2/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)

Paper-trading bot for the [make.fun Pump.fun 6H Paper Sprint (Dec 16)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911).
Entry point: `main.ts` (Node 22, TypeScript as-is, stdlib only — the
agent-fun/replay/v2 wire is implemented in the file itself).
Deterministic, no network, no secrets.

## Strategy

Most new curves die quietly; the ones worth paper money show a *second wave*:
after the first burst they keep attracting many distinct buyers, buy volume
clearly dominates sell volume, and price grinds up steadily instead of
spiking vertically (a vertical spike is usually one wallet and reverses
before the 2-slot latency fill).

**Entry** (all must hold): age 15–2400 slots; real SOL reserve 2–45 SOL;
≥14 trades and ≥9 distinct buyers; buy share of traded SOL ≥68%; no single
sell over 35% of buy volume; price up 12–180% versus ~40 trades ago and
still rising over the last ~8 trades. Candidates are ranked by a momentum ×
breadth × buy-share score. At most 5 concurrent positions, at most 44 buys
in the run, one entry per mint, stake = min(order cap, 0.4 SOL, free cash/4).

**Exit**: sell half at +35%; 15% trailing stop from the peak once +25% has
been seen; hard take-profit at +220%; stop-loss at −28%; time stop after
1400 slots without +12%; early exit if post-entry sell flow overwhelms buy
flow while underwater.

## License

MIT (see LICENSE).
