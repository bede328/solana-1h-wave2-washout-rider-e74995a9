# Strategy — Wave2 Sequential Washout Rider

Template: `solana-bars-1h`, harness `bars-replay/v1`, ranking `net_pnl`
(micro-USDC), capital 10,000 USDC, long-only, 25% max weight per name,
orders decided on bar k fill at bar k+1 open, 10bps fee + 5bps slippage
+ constant-product pool-depth impact. Final window: 72 hourly bars
after entries close; must beat buy-and-hold, at least 8 trades,
max drawdown at most 25%.

## What the dev tape says

On the published dev window (136 hourly bars, all seven names down
3–14%, buy-and-hold about -8.9%):

- Momentum is toxic: names up over 6–24h keep falling over the next
  6–12h on average. Chasing strength or running a momentum sleeve
  loses money in every variant tested.
- Deep washouts bounce: entries after -3% or worse over 24h average
  roughly +0.8% over the next 6h and +1.2% over 12h, with win rates
  around 60–70%. Shallow dips (-1%) have no edge after fees.
- Buying the first hour of a crash is the main leak: a falling-knife
  guard (skip if the last hour fell more than -1%) and refusing
  cold-start buys before a 6h lookback exists both improve the worst
  rolling 72h windows materially.

## Rules (all causal, closes seen so far only)

Entry tiers, deepest score first, at most 2 new positions per bar
(sequential schedule), each 24.5% of equity (near the weight cap),
at most 4 positions:

- 24h return <= -5.0%, or 12h <= -4.0%, or 6h <= -3.0% (washout)
- or 24h >= +3.0% with 6h pullback <= -1.5% (trend pullback, so a
  rising final tape is not sat out entirely)
- skip if the last hour fell more than -1% (falling knife)

Exits: +2.5% take-profit, -4.5% stop-loss, 24-bar time-stop.
Drawdown guard: equity 6% below its run peak pauses new entries
for 6 bars. Minimum-trades guard: from bar 48, if fewer than 8
orders have been placed and nothing is held, probe the deepest
12h dip at 12% of equity every 4 bars.

## Measured (independent simulator, next-open fills, fees + impact)

- Full dev window: about +6.3% net, ~31 trades, max drawdown ~4%
- First half / second half: both positive (about +4.5% / +1.6%)
- At 2x fees: still positive (about +5.3%)
- Rolling 72h windows (the final's shape, cold start each time):
  median about +0.7%, worst about -1.1%, most windows positive
- Buy-and-hold on the same dev window: about -8.9%

Parameters were chosen for robustness across halves, rolling
windows and fee stress, not for the single best dev score: the
final window is a different tape, so a schedule fitted bar-by-bar
to dev would not transfer.
