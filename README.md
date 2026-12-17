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

## Dev-window tuning log

Measured with the kit's local grader (process driver, worktree) in the
session that produced v3; the final window is unseen, so these numbers are
a sanity check on direction, not a forecast:

| variant | net PnL (SOL) | coins | win rate |
| --- | ---: | ---: | ---: |
| late entry, 0.25–0.55 SOL stakes, slow exits | −1.148 | 45 | 17.8% |
| tightened late entry | −1.069 | 44 | 13.6% |
| fast exits, smaller stakes | −0.618 | 44 | 18.2% |
| earlier entry (age ≥5, reserve 1–20) | −0.264 | 42 | 23.8% |
| exit loosened (TP +50%, trailing 12%) | −0.112 | 42 | 28.6% |

Rejected on the same window: entering even earlier (age ≥2, −0.348),
demanding higher buy-share (≥68%, −0.221), capping momentum at +60%
(−0.200), and tighter buy slippage (400 bps, −0.114). Guardrails (≥20
round-trip coins, drawdown ≤50%) were met by every variant; the final
variant's max drawdown was 1.8% with fees of about 0.087 SOL.

## License

MIT (see LICENSE).
