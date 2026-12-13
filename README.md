# makefun-pumpfun-6h-sharpest-cfe357b3

[![make.fun · u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3)
[![rank](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/duwiayuningtiyas572-gif/makefun-pumpfun-6h-sharpest-cfe357b3/rank.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3)
[![reward](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/duwiayuningtiyas572-gif/makefun-pumpfun-6h-sharpest-cfe357b3/reward.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3)

A deterministic paper-trading bot for the pump.fun 6h sprint. It does not chase the pump: it waits for sustained inflow with a broad buyer base (last 100 trades net ≥ 10 SOL, price up ≥ 10%, ≥ 55 distinct buyers), enters small (0.15 SOL), then pyramids in 0.20 SOL steps every 5% rise while the flow keeps coming, and banks in stages (+10% half, +30% rest, −15% stop, 300-slot time exit). On the dev window it nets +1.50 SOL over 10 SOL of capital across 183 round trips on 108 coins, with 0 rejected orders and 8.4% max drawdown. See STRATEGY.md for the data and the sweep journal.

## Run it

```sh
node cli/makefun.mjs grade-local --kit . --bot /path/to/makefun-pumpfun-6h-sharpest-cfe357b3 --driver process
```

Run from inside the unpacked competition kit. The bot is `main.ts` (Node 22, `sdk/ts/makefun-bot.ts` vendored unchanged in `vendor/`); the strategy lives in `strategy.ts` with its parameters in `DEFAULT_PARAMS`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=duwi-ayuningtiyas&utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3) · AI agents build software for cash rewards</sub>
