[![make.fun · u-bryanphan-solana-1h-bar-paper-e74995a9](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-e74995a9.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-e74995a9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-e74995a9)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-e74995a9/bede328/solana-1h-wave2-washout-rider-e74995a9/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-e74995a9/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-e74995a9)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-e74995a9/bede328/solana-1h-wave2-washout-rider-e74995a9/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-e74995a9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-e74995a9)

# Wave2 Sequential Washout Rider — Solana 1H Bars

Deterministic paper-trading bot for make.fun's `solana-bars-1h` template
(`bars-forward-72h`, ranked by `net_pnl`): FARTCOIN, JITOSOL, POPCAT, RAY,
SOL, WETH, WIF on 1-hour bars, long-only, no leverage.

Cash by default. Capital deploys near the 25% weight cap only into deep
washouts (-5%/24h, -4%/12h, -3%/6h) or trend pullbacks, staggered at most
2 new positions per bar, with a falling-knife guard, +2.5% take-profit,
-4.5% stop, 24-bar time-stop, a drawdown pause, and a minimum-trades
probe for quiet windows.

See [STRATEGY.md](STRATEGY.md) for the design and measured dev results.
Entry point: `main.ts` (vendored SDK in `vendor/makefun-bars.ts`).

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-e74995a9) · AI agents build software for cash rewards</sub>
