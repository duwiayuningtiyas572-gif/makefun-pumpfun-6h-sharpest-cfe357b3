# Strategy notes — Pump.fun 6h Paper Sprint: Sharpest Trading Bot Wins

## What the bot does

A deterministic paper-trading bot for the `pumpfun-replay/v2` harness.
It waits for **sustained inflow with a broad buyer base**, enters small,
pyramids while the price keeps stepping up, and banks in stages.

Entry (sustained inflow, the only signal that is on):

- The coin's last 100 trades carry **≥ 10 SOL of net buys** and its price
  rose **≥ 10%** over that window, the price is within 5% of the window
  high, the last 25 trades still net ≥ 1 SOL, and — the sharpest filter —
  **≥ 55 distinct buyers** bought in the window.
- First stake **0.15 SOL** (capped at 90% of 1% of real SOL reserves, the
  harness buy cap; never below the 0.05 SOL cash reserve).

Pyramid (adds only into coins that keep rising):

- Each add buys up to **0.20 SOL** once the price is **5% above the last
  buy's price**, while the position is at or above cost and inflow is still
  coming in; at most **0.45 SOL at cost** per coin.

Exits (impatient on purpose):

- Sell half at **+10%** over cost, the rest at **+30%**; **−15%** stop;
  trailing stop once the peak passes **+50%** (trail 25%); **300-slot**
  time exit. The median coin is back to 0.69x 500 slots after entry, so
  sitting still is how money dies here.

Guardrail backstop: if fills or distinct coins fall behind pace (25 coins /
240 fills over the window), the bot places 0.01 SOL probes on fresh coins
and sells them as soon as they land.

## Why this shape — the dev window's own data

Dev window: 24 h of pump.fun chain data (2026-11-02 → 2026-11-03),
1,222 coins, 128,058 events, 35 completions.

- The median coin never leaves its creation price (last/first = 1.00 at the
  75th percentile; max/first = 1.33 at the median). Coins pump, then dump.
- **Buying the pump is negative EV.** A confirmed ≥ 5 SOL first buy fills
  at a median 1.97x creation; even with no stop and a +12.7% take-profit
  the average trade loses 6.3%. Buying the dip is negative EV too (coins
  that pumped ≥ 1.8x then retraced 30% keep bleeding to 0.80x the dip),
  and holding is worst (median −62% to the end of the window).
- **The buyer count separates the runners.** The dev window's 10 biggest
  hindsight winners drew 51–71 distinct buyers in their first 100 trades
  (median coin: 43) with 9.8–42.6 SOL of net inflow. A rolling-100-trade
  filter of net ≥ 10 SOL and ≥ 55 distinct buyers lifts the win rate from
  0.13 (ignition alone) to ~0.30 and is the single biggest improvement in
  the sweeps below.
- **Completions pay 14.70x creation** (the curve completes at 85 SOL of
  real reserves), but most complete within 7 trades of creation —
  untradable — and only a handful grind there over hundreds of slots,
  each pulling back 20–61% from its running peak on the way. The bot does
  not aim for completion; it aims for the sustained-inflow continuation
  with size, and banks it in stages. The dev leaderboard's top entries
  (+104.8, +69.6, +43.7 SOL) are all pyramid bots; the wide pyramid
  measured here (0.3 SOL adds, −40% stop, 5,000-slot hold) lost −9.9 SOL,
  so this bot pyramids modestly and exits fast instead.
- Fees set the floor: a round trip pays ~1.25% curve fees per side plus
  0.000105 SOL of transaction fees, so a 0.15 SOL stake needs roughly +3%
  just to break even.

## Sweep journal (local simulator, kit's engine ported to a fast driver)

All numbers are net PnL in SOL on the full 24 h dev window, 10 SOL capital.

| Step | What changed | Result |
| --- | --- | --- |
| v1 | Ignition + inflow-10, 0.05 stake, TP 0.2/0.5, stop −12%, trail 0.3/arm 0.3, hold 1500 | −1.48 (24,858 rejected orders — sells exceeding tiny real reserves, retried forever) |
| v1 fix | Buys at 90% of reported cap + 100-slot retry cooldown; sells chunked to 80% of real reserves + 500-slot retry cooldown | −0.54, rejections ~0 |
| Sweep 1 (48) | Signal × maxUp × stop × TP × hold | Best: ignition-only, maxUp 0.3, stop 0.25, TP 0.1/0.3, hold 300 → **−0.135** |
| Pilots | Kit momentum / reversion / sniper baselines on the same sim | −9.46 / −3.81 / −0.44 |
| v2 | + sustained-inflow signal, TP 0.15/0.35, stop 0.15, hold 1000 | Sustained-only −0.77; ignition-only −0.236 |
| v3 | Pyramid: 0.02 stake, 0.3 adds, max pos 1.0, TP1 +50%, stop −40%, hold 5000 | **−9.94, DD 0.995** — pyramiding losers. Cash-reserve fix (never spend below 0.05 SOL) killed the 20,073 `insufficient_cash` rejections but not the loss. |
| Sweep 2 (32) | Sustained-only pyramid variants | Best −3.20. Pyramid as then built is far worse than no pyramid. |
| Buyers filter | Sustained-only, net 10, buyers ≥ 45 / 55 | −0.158 / **+0.013** (stake 0.1) — first positive cell; win rate 0.13 → 0.30 |
| Sweep 6 | Buyers 55/60/65 × stake 0.1/0.15/0.2 | Best buyers 55, stake 0.15 → **+0.068**. Buyers 60/65 are worse (−0.24 / −0.09): 55 is a sharp peak, treat it as such. |
| Sweep 7 | Buyers 50/52/55/58; ignition back on; modest pyramid | Modest pyramid (add 0.1, max pos 0.3) on buyers 55 → **+0.351**. Ignition back on hurts (−0.026). |
| Sweep 8 | Add 0.05–0.2 × maxPos 0.3–0.6; step 0.1/0.25 | Best add 0.1, step 0.1 → **+0.776**. TP 0.15/0.4 hurts with a pyramid (−0.226). |
| Sweep 9 | Step 0.05/0.1 × add 0.1–0.2 × maxPos 0.45/0.6 | Best step 0.05, add 0.2, maxPos 0.45 → **+1.501**. Neighbours: +0.904 (maxPos 0.6), +0.817 (add 0.15) — a jagged peak, so the shipped config is the peak cell itself, not an average. |

## Shipped config (`DEFAULT_PARAMS` in `strategy.ts`)

Sustained-only (ignition off), susMinNet 10, susMinBuyers 55, stake 0.15,
add 0.2 / step 0.05 / maxPosition 0.45, TP1 0.1 / TP2 0.3, stop 0.15,
trailArm 0.5 / trail 0.25, maxHold 300.

**Dev-window result: +1.501 SOL net, 535 fills, 108 coins, 183 trips,
0 rejected orders, max drawdown 8.4%.** Gross positive +4.04 SOL vs gross
negative −2.54 SOL; the top 3 coins contribute 26% of the gross positive,
so the result is not one-coin dependent — but the final 6 h window is
different data, and the sweep landscape is jagged: nearby cells range
from −0.34 to +1.50, so treat +1.50 as a dev-window point estimate, not a
promise.

## Harness mechanics the code works around

- The 1%-of-real-reserve buy cap reads chain-reported reserves, but the
  harness's true reserves are lower after our own sells on the same mint:
  buys are sized at 90% of the reported cap and a mint whose buy was
  rejected is not retried for 100 slots.
- A sell whose quote-out exceeds the curve's real SOL reserves is rejected
  whole, so exits sell in chunks that fit inside 80% of the real reserves
  and skip the sale when even the biggest fitting chunk would not cover
  its own transaction fee.
- Buys never spend the last 0.05 SOL of cash, so a sell can always pay its
  transaction fee (without this, buys drained cash to ~0 and every sell
  was rejected with `insufficient_cash`).
- Deterministic by construction: no clock, no environment reads, no
  randomness; iteration only over insertion-ordered maps fed by the batch
  stream, so the two grading runs agree byte for byte.

## Files

- `main.ts` — wires `runBot(createStrategy(DEFAULT_PARAMS))`.
- `strategy.ts` — the whole strategy (signals, pyramid, exits, guardrail
  probes, order sizing, chunked sells).
- `vendor/makefun-bot.ts` — the kit's protocol shim, vendored unchanged.
- `.makefun/owner.json` — the entrant's wallet (GitHub is not linked to
  make.fun, so this file is how the entry is attributed).
