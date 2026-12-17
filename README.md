# pumpfun-sprint-dec16-01-v2 — "Second Wave v3"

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
clearly dominates sell volume both overall and in the most recent trades, no
single wallet accounts for the pump, and price grinds up steadily instead of
spiking vertically (a vertical spike usually reverses before the 2-slot
latency fill).

**Entry** (all must hold): age 5–1200 slots; real SOL reserve 1–20 SOL;
≥8 trades and ≥6 distinct buyers with buyers/trades ≥0.4; buy share of
traded SOL ≥62% overall and ≥60% over the last 12 trades; biggest single buy
≤40% and biggest single sell ≤35% of buy volume; price up 5–100% versus
~40 trades ago, still rising over the last ~8 trades without near-doubling
inside them. Candidates are ranked by momentum × breadth × buy-share ×
recent-flow score, and stake scales with that score (0.10–0.22 SOL cap,
still bounded by the order cap and free cash/4). At most 5 concurrent
positions, at most 48 buys in the run, one entry per mint. Parameters were
tuned against the kit's local grader: entering earlier with smaller stakes
and faster exits improved the dev-window result from about −1.15 SOL to
about −0.11 SOL.

**Exit**: sell a third at +25%; 12% trailing stop from the peak once +25%
has been seen; hard take-profit at +50%; stop-loss at −15%; time stop
after 900 slots without +5%; early exit if post-entry sell flow overwhelms
buy flow while underwater.

## License

MIT (see LICENSE).
