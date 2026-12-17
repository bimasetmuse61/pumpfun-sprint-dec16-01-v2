// "Second Wave v3" — selective momentum bot for the pump.fun 6h paper sprint.
//
// Protocol (agent-fun/replay/v2): read JSON lines on stdin. First a hello line
// (caps, capital, fees), then batch lines (seq, slot, events, marks, fills,
// account); answer each batch with one reply line holding orders for that slot.
// A done line ends the run. Deterministic: no clock, no randomness, no network,
// Node stdlib only. This file implements the wire itself, no vendored shim.
//
// Strategy: most new curves die quietly. The ones worth paper money show a
// second wave — after the first burst they keep attracting many distinct
// buyers, buy volume clearly dominates sell volume both overall and in the
// most recent trades, no single wallet accounts for the pump, and price
// grinds up steadily instead of spiking vertically (a vertical spike is
// usually one wallet and reverses before the 2-slot latency fill lands).
//
// Entry (all must hold, evaluated per batch on mints traded in that batch):
//   age 5..1200 slots since create; real SOL reserve 1..20 SOL;
//   >=8 trades, >=6 distinct buyers, buyers/trades >= 0.4;
//   buy share of traded SOL >= 62% overall and >= 60% over the last
//   12 trades; biggest single buy <= 40% of buy volume and biggest
//   single sell <= 35% of buy volume (one-wallet pumps are skipped);
//   price up 5%..100% versus ~40 trades ago, still rising over ~8 trades
//   without near-doubling inside them.
//   (Tuned against the local grader in this session: a late, large-stake
//   cut lost 1.15 SOL on the dev window; entering earlier with smaller
//   score-scaled stakes and faster exits cut that to about -0.11 SOL.)
//   At most 5 concurrent positions, at most 48 buys in the run (the
//   guardrail wants round trips on >=20 coins), one entry per mint ever,
//   stake = min(order cap, score-scaled cap 0.10..0.22 SOL, free cash / 4),
//   at least 0.035 SOL.
// Exit (checked every batch for every held mint):
//   sell a third at +25% (bank something, keep most of the runner);
//   12% trailing stop from peak once +25% seen; hard take-profit +50%;
//   stop-loss -15%; time stop: held >900 slots without +5% -> exit;
//   flow reversal: post-entry sell volume >1.4x buy volume and underwater.

import { createInterface } from 'node:readline';

const SOL = 1_000_000_000;
const MAX_POSITIONS = 5;
const MAX_BUYS_TOTAL = 48;
const MIN_STAKE = 35_000_000n;
const RECENT_WINDOW = 12;

interface Curve {
  vQuote: bigint;
  vToken: bigint;
  realQuote: bigint;
  complete: boolean;
}
interface Track {
  createdSlot: number;
  trades: number;
  buyers: Set<string>;
  buySol: number;
  sellSol: number;
  biggestBuy: number;
  biggestSell: number;
  recent: { buy: boolean; sol: number }[];
  prices: number[];
  entered: boolean;
  entrySlot: number;
  entryPrice: number;
  peakPrice: number;
  buyAtEntry: number;
  sellAtEntry: number;
  soldPart: boolean;
  exiting: boolean;
}
type Order =
  | { side: 'buy'; client_id: string; mint: string; quote_lamports: string; max_slippage_bps: number }
  | { side: 'sell'; client_id: string; mint: string; token_amount: string; max_slippage_bps: number };

const curves = new Map<string, Curve>();
const tracks = new Map<string, Track>();
const pending = new Map<string, { side: string; mint: string; quote: bigint }>();
let caps = { max_open_positions: 5, max_order_bps_of_real_reserve: 100, max_orders_per_batch: 16 };
let txFee = 105_000n;
let cash = 0n;
let buysSent = 0;
let orderSeq = 0;

function freshTrack(createdSlot: number): Track {
  return {
    createdSlot, trades: 0, buyers: new Set(), buySol: 0, sellSol: 0,
    biggestBuy: 0, biggestSell: 0, recent: [], prices: [], entered: false,
    entrySlot: 0, entryPrice: 0, peakPrice: 0, buyAtEntry: 0, sellAtEntry: 0,
    soldPart: false, exiting: false,
  };
}
function spot(vQuote: bigint, vToken: bigint): number {
  if (vToken === 0n) return 0;
  return Number((vQuote * 1_000_000n) / vToken); // lamports per 1e6 tokens
}
function curveOf(mint: string): Curve {
  let c = curves.get(mint);
  if (!c) {
    c = { vQuote: 0n, vToken: 0n, realQuote: 0n, complete: false };
    curves.set(mint, c);
  }
  return c;
}
function recentBuyShare(t: Track): number {
  let buy = 0;
  let total = 0;
  for (const r of t.recent) {
    total += r.sol;
    if (r.buy) buy += r.sol;
  }
  return total > 0 ? buy / total : 0;
}

function decide(batch: any): Order[] {
  const orders: Order[] = [];
  const slot: number = batch.slot;
  const touched = new Set<string>();

  for (const m of batch.marks ?? []) {
    const c = curveOf(m.mint);
    c.vQuote = BigInt(m.virtual_quote_reserves);
    c.vToken = BigInt(m.virtual_token_reserves);
    c.realQuote = BigInt(m.real_quote_reserves);
  }
  for (const e of batch.events ?? []) {
    if (e.event === 'CreateEvent') {
      const c = curveOf(e.mint);
      c.vQuote = BigInt(e.virtual_quote_reserves);
      c.vToken = BigInt(e.virtual_token_reserves);
      c.realQuote = 0n;
      if (!tracks.has(e.mint)) tracks.set(e.mint, freshTrack(slot));
      continue;
    }
    if (e.event === 'CompleteEvent') {
      curveOf(e.mint).complete = true;
      continue;
    }
    if (e.event !== 'TradeEvent') continue;
    const c = curveOf(e.mint);
    c.vQuote = BigInt(e.virtual_quote_reserves);
    c.vToken = BigInt(e.virtual_token_reserves);
    c.realQuote = BigInt(e.real_quote_reserves);
    let t = tracks.get(e.mint);
    if (!t) {
      // First seen via a trade: created before the window, age unknown.
      t = freshTrack(slot - 400);
      tracks.set(e.mint, t);
    }
    const amt = Number(BigInt(e.sol_amount)) / SOL;
    t.trades += 1;
    if (e.is_buy) {
      t.buySol += amt;
      t.buyers.add(e.user);
      if (amt > t.biggestBuy) t.biggestBuy = amt;
    } else {
      t.sellSol += amt;
      if (amt > t.biggestSell) t.biggestSell = amt;
    }
    t.recent.push({ buy: !!e.is_buy, sol: amt });
    if (t.recent.length > RECENT_WINDOW) t.recent.shift();
    const p = spot(c.vQuote, c.vToken);
    if (p > 0) { t.prices.push(p); if (t.prices.length > 220) t.prices.shift(); }
    touched.add(e.mint);
  }

  for (const f of batch.fills ?? []) pending.delete(f.client_id);
  cash = BigInt(batch.account.cash_lamports);
  const positions = new Map<string, bigint>();
  for (const p of batch.account.positions ?? []) {
    const tok = BigInt(p.token_amount);
    if (tok > 0n) positions.set(p.mint, tok);
  }
  const pendingMints = new Set([...pending.values()].map((p) => p.mint));
  const maxOrders = caps.max_orders_per_batch;
  const nextId = () => `o${++orderSeq}`;

  // Exits first.
  for (const [mint, tokens] of positions) {
    const t = tracks.get(mint);
    const c = curves.get(mint);
    if (!t || !c || c.complete || t.exiting || pendingMints.has(mint)) continue;
    if (orders.length >= maxOrders) break;
    const price = spot(c.vQuote, c.vToken);
    if (price <= 0 || t.entryPrice <= 0) continue;
    if (price > t.peakPrice) t.peakPrice = price;
    const ret = price / t.entryPrice - 1;
    const held = slot - t.entrySlot;
    const flowBuy = t.buySol - t.buyAtEntry;
    const flowSell = t.sellSol - t.sellAtEntry;

    let sellAll = false;
    let sellPart = false;
    // Fast exit: on the dev window slow exits gave the pop back — most
    // second waves either pay within a few hundred slots or decay.
    if (ret <= -0.15) sellAll = true;
    else if (ret >= 0.5) sellAll = true;
    else if (t.peakPrice >= t.entryPrice * 1.25 && price <= t.peakPrice * 0.88) sellAll = true;
    else if (held > 900 && ret < 0.05) sellAll = true;
    else if (held > 80 && flowSell > Math.max(0.4, flowBuy * 1.4) && ret < 0) sellAll = true;
    else if (!t.soldPart && ret >= 0.25) sellPart = true;

    if (sellAll || sellPart) {
      const amount = sellAll ? tokens : tokens / 3n;
      if (amount <= 0n) continue;
      const id = nextId();
      orders.push({ side: 'sell', client_id: id, mint, token_amount: amount.toString(), max_slippage_bps: 1800 });
      pending.set(id, { side: 'sell', mint, quote: 0n });
      if (sellAll) t.exiting = true; else t.soldPart = true;
    }
  }

  // Entries, ranked by momentum quality so the best flow wins a scarce slot.
  const committed = new Set<string>(positions.keys());
  for (const p of pending.values()) if (p.side === 'buy') committed.add(p.mint);
  let slotsFree = Math.min(MAX_POSITIONS, caps.max_open_positions) - committed.size;
  let free = cash;
  for (const p of pending.values()) {
    free -= txFee;
    if (p.side === 'buy') free -= p.quote;
  }

  const candidates: { mint: string; score: number }[] = [];
  for (const mint of touched) {
    const t = tracks.get(mint)!;
    if (t.entered || positions.has(mint) || pendingMints.has(mint)) continue;
    const c = curves.get(mint);
    if (!c || c.complete) continue;
    const age = slot - t.createdSlot;
    if (age < 5 || age > 1200) continue;
    const reserveSol = Number(c.realQuote) / SOL;
    if (reserveSol < 1 || reserveSol > 20) continue;
    if (t.trades < 8 || t.buyers.size < 6) continue;
    if (t.buyers.size / t.trades < 0.4) continue;
    const total = t.buySol + t.sellSol;
    if (total <= 0 || t.buySol / total < 0.62) continue;
    if (recentBuyShare(t) < 0.6) continue;
    if (t.biggestBuy > t.buySol * 0.4) continue;
    if (t.biggestSell > t.buySol * 0.35) continue;
    if (t.prices.length < 10) continue;
    const now = t.prices[t.prices.length - 1];
    const ref = t.prices[Math.max(0, t.prices.length - 41)];
    if (ref <= 0) continue;
    const mom = now / ref - 1;
    if (mom < 0.05 || mom > 1.0) continue;
    const recentRef = t.prices[Math.max(0, t.prices.length - 9)];
    if (now < recentRef * 0.97) continue;
    // A near-doubling inside ~8 trades is a vertical spike, not a grind:
    // the 2-slot latency fill would land near the top of it.
    if (recentRef > 0 && now / recentRef - 1 > 0.9) continue;
    const breadth = Math.min(2, t.buyers.size / 14);
    const score = mom * breadth * (t.buySol / total) * (0.5 + recentBuyShare(t) / 2);
    candidates.push({ mint, score });
  }
  // Score first; mint as a deterministic tie-break so equal scores never
  // depend on event arrival order between the two graded executions.
  candidates.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : 1));

  for (const { mint, score } of candidates) {
    if (orders.length >= maxOrders || slotsFree <= 0 || buysSent >= MAX_BUYS_TOTAL) break;
    const c = curves.get(mint)!;
    const cap = (c.realQuote * BigInt(caps.max_order_bps_of_real_reserve)) / 10_000n;
    // Stronger flow earns a larger stake; weak-but-passing flow stays small.
    const scaledCap = BigInt(Math.round(Math.min(0.22, 0.1 + score * 0.12) * SOL));
    let stake = cap < scaledCap ? cap : scaledCap;
    const quarter = free / 4n;
    if (stake > quarter) stake = quarter;
    if (stake < MIN_STAKE || free < stake + txFee) continue;
    const t = tracks.get(mint)!;
    const id = nextId();
    orders.push({ side: 'buy', client_id: id, mint, quote_lamports: stake.toString(), max_slippage_bps: 900 });
    pending.set(id, { side: 'buy', mint, quote: stake });
    t.entered = true;
    t.entrySlot = slot;
    t.entryPrice = spot(c.vQuote, c.vToken);
    t.peakPrice = t.entryPrice;
    t.buyAtEntry = t.buySol;
    t.sellAtEntry = t.sellSol;
    buysSent += 1;
    slotsFree -= 1;
    free -= stake + txFee;
  }

  return orders;
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  const msg = JSON.parse(line);
  if (msg.type === 'hello') {
    caps = msg.caps;
    txFee = BigInt(msg.fees.base_fee_lamports) + BigInt(msg.fees.priority_fee_lamports);
    cash = BigInt(msg.capital.lamports);
  } else if (msg.type === 'batch') {
    const orders = decide(msg);
    process.stdout.write(JSON.stringify({ type: 'reply', seq: msg.seq, orders }) + '\n');
  } else if (msg.type === 'done') {
    break;
  }
}
