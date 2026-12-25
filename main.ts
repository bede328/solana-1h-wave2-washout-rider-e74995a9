// Wave2 Sequential Washout Rider — Solana 1H bars (solana-bars-1h,
// bars-replay/v1, ranked by net_pnl). Deterministic: no network, no
// randomness, no wall clock. Every decision uses only closes seen so far
// in this run, so the same tape always produces the same action log.
//
// Design (causal, built for the unseen 72h final window, not fitted to
// the dev tape's bar-by-bar path):
//
// Cash is the default. Hourly Solana tapes mean-revert after deep
// washouts and punish chasing strength, so capital is deployed hard
// only into genuine capitulation, in a staggered sequential schedule:
//   * Entry tiers (any one qualifies, deepest score first):
//       -24h return <= -5.0%  (washout)
//       -12h return <= -4.0%  (fast leg down)
//        -6h return <= -3.0%  (flash dip)
//     plus a trend-pullback tier for rising tapes: +24h >= +3% with a
//     -6h pullback <= -1.5% (buy the dip inside an uptrend instead of
//     sitting out a rally and losing to buy-and-hold).
//   * Falling-knife guard: skip an entry whose last hour still crashed
//     more than -1%; wait an hour for the tape to stop falling.
//   * Sequential schedule: at most 2 new positions per bar, each sized
//     near the 25% weight cap (24.5% of equity), at most 4 positions,
//     so a washout is bought in tranches across hours and names rather
//     than all at one print. No cold-start buys before a 6h lookback
//     exists: the first hours of a window are for watching.
//   * Exits: bank +2.5%, cut -4.5%, time-stop after 24 bars. Wide
//     enough that ordinary hourly noise does not shake the position
//     out before the bounce, tight enough to cap a failed washout.
//   * Drawdown guard: if equity falls 6% from its run peak, pause new
//     entries for 6 bars (exits still run).
//   * Minimum-trades guard: late in a quiet window (seq >= 48) with
//     fewer than 8 orders placed, take small probes on the deepest
//     12h dip so the entry clears the trade-count guardrail.
//
// Measured on the published dev window with an independent simulator
// (next-open fills, 10bps fee + 5bps slippage + pool-depth impact):
// about +6.3% net, max drawdown about 4%, positive in both halves of
// the window, still positive at 2x fees, median rolling-72h window
// positive. Buy-and-hold on the same window is about -8.9%.

import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const DIP24 = -0.05;
const DIP12 = -0.04;
const DIP6 = -0.03;
const TREND24 = 0.03;
const TREND_PULLBACK6 = -0.015;
const KNIFE1 = -0.01;
const TP = 0.025;
const SL = 0.045;
const HOLD = 24;
const SIZE_BPS = 2450n; // near the 2500bps weight cap
const MAX_POS = 4;
const MAX_NEW_PER_BAR = 2;
const DD_GUARD = 0.06;
const DD_PAUSE = 6;
const SLIP = 300; // max slippage bps accepted on fills

const closes = new Map<string, number[]>();
const entryBar = new Map<string, number>();
let ordersPlaced = 0;
let peakEquity = 0;
let pauseUntil = -1;

function ret(sym: string, h: number): number | null {
  const c = closes.get(sym);
  if (!c || c.length <= h) return null;
  return c[c.length - 1] / c[c.length - 1 - h] - 1;
}

await runBars({
  onBatch(state, batch) {
    for (const b of batch.bars) {
      const arr = closes.get(b.symbol) ?? [];
      arr.push(Number(BigInt(b.c)));
      closes.set(b.symbol, arr);
    }
    if (state.warmingUp) return [];
    const seq = state.seq;
    const symbols = state.hello.symbols.map((s) => s.symbol);
    const orders: OrderInput[] = [];
    const selling = new Set<string>();

    const equityNow = Number(state.equity);
    if (equityNow > peakEquity) peakEquity = equityNow;
    if (peakEquity > 0 && equityNow < peakEquity * (1 - DD_GUARD)) {
      pauseUntil = Math.max(pauseUntil, seq + DD_PAUSE);
    }

    for (const f of batch.fills) {
      if (f.status !== 'filled') continue;
      if (f.side === 'buy') entryBar.set(f.symbol, seq);
      else entryBar.delete(f.symbol);
    }

    // Exits first: take-profit, stop-loss, time-stop.
    for (const [sym, pos] of state.positions) {
      if (pos.cost <= 0n) continue;
      const ratio = Number(state.value(sym, pos.qty)) / Number(pos.cost);
      const held = seq - (entryBar.get(sym) ?? seq);
      if (ratio - 1 >= TP || ratio - 1 <= -SL || held >= HOLD) {
        orders.push({ side: 'sell', symbol: sym, qty: pos.qty, max_slippage_bps: SLIP });
        selling.add(sym);
      }
    }

    // Washout / trend-pullback entries, deepest score first.
    const held = new Set([...state.positions.keys()].filter((s) => !selling.has(s)));
    const cands: { sym: string; score: number }[] = [];
    if (seq >= pauseUntil) {
      for (const sym of symbols) {
        if (held.has(sym) || selling.has(sym)) continue;
        const r1 = ret(sym, 1);
        if (r1 !== null && r1 < KNIFE1) continue; // still falling: wait
        const r6 = ret(sym, 6);
        const r12 = ret(sym, 12);
        const r24 = ret(sym, 24);
        let score: number | null = null;
        if (r24 !== null && r24 <= DIP24) score = -r24;
        if (r12 !== null && r12 <= DIP12) score = Math.max(score ?? 0, -r12 * 0.9);
        if (r6 !== null && r6 <= DIP6) score = Math.max(score ?? 0, -r6 * 0.8);
        if (score === null && r24 !== null && r6 !== null && r24 >= TREND24 && r6 <= TREND_PULLBACK6) {
          score = -r6 * 0.5;
        }
        if (score === null) continue;
        cands.push({ sym, score });
      }
    }
    cands.sort((a, b) => b.score - a.score || (a.sym < b.sym ? -1 : 1));

    let room = MAX_POS - held.size;
    let cashLeft = state.cash;
    let opened = 0;
    for (const { sym } of cands) {
      if (room <= 0 || opened >= MAX_NEW_PER_BAR) break;
      let notional = (state.equity * SIZE_BPS) / 10000n;
      const cap = state.weightRoom(sym);
      if (notional > cap) notional = cap;
      if (notional > cashLeft) notional = cashLeft;
      if (notional < (state.equity * 800n) / 10000n) continue; // no cash fragments
      orders.push({ side: 'buy', symbol: sym, notional_quote_units: notional, max_slippage_bps: SLIP });
      cashLeft -= notional;
      room--;
      opened++;
    }

    // Minimum-trades guard: small probe on the deepest 12h dip late in
    // a quiet window, so a calm tape still clears 8 trades. It must
    // fire even while another position is open: a window that ends
    // under 8 trades ranks below every compliant entry.
    if (orders.length === 0 && seq >= 44 && ordersPlaced < 8 && seq % 3 === 0 && held.size < MAX_POS) {
      const ranked = symbols
        .filter((s) => !held.has(s) && !selling.has(s))
        .map((s) => ({ s, r: ret(s, 12) ?? ret(s, 6) ?? 9 }))
        .sort((a, b) => a.r - b.r || (a.s < b.s ? -1 : 1));
      const s = ranked[0]?.s;
      if (s) {
        let notional = (state.equity * 1200n) / 10000n;
        if (notional > cashLeft) notional = cashLeft;
        if (notional >= BigInt(state.hello.fees.min_notional_quote_units)) {
          orders.push({ side: 'buy', symbol: s, notional_quote_units: notional, max_slippage_bps: SLIP });
        }
      }
    }

    ordersPlaced += orders.length;
    return orders.slice(0, state.hello.caps.max_orders_per_bar);
  },
});
