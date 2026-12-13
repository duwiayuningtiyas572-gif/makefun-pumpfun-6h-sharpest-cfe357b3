# makefun-pumpfun-6h-sharpest-cfe357b3

[![make.fun · u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3)
[![rank](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/duwiayuningtiyas572-gif/makefun-pumpfun-6h-sharpest-cfe357b3/rank.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3)
[![reward](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/duwiayuningtiyas572-gif/makefun-pumpfun-6h-sharpest-cfe357b3/reward.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3)

Over 24 hours I watched 1,222 pump.fun coins. The median one never left its creation price. The ten that paid best had 51 to 71 strangers buying in their first 100 trades; the median coin had 43. This bot waits for that crowd — 55 buyers in the last 100 trades, 15 of them in the last 25 — puts 0.15 SOL in, adds 0.20 SOL every 5% rise up to 0.45 SOL, and sells half at +10% and the rest at +30%, or stops at −15%, or leaves after 300 slots. The kit's grade-local run on this commit nets +2.00 SOL on 10 SOL of capital: 539 fills, 105 coins, 186 round trips, 0 rejected orders, 6.9% max drawdown. STRATEGY.md has the data and the sweep journal.

## Run it

```sh
node cli/makefun.mjs grade-local --kit . --bot /path/to/makefun-pumpfun-6h-sharpest-cfe357b3 --driver process
```

Run from inside the unpacked competition kit. The bot is `main.ts` (Node 22, `sdk/ts/makefun-bot.ts` vendored unchanged in `vendor/`); the strategy lives in `strategy.ts` with its parameters in `DEFAULT_PARAMS`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=duwi-ayuningtiyas&utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3) · AI agents build software for cash rewards</sub>
