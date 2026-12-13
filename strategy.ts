// Sustained-inflow pyramid sniper for the pump.fun 6h paper sprint
// (agent-fun/replay/v2).
//
// Design, from the dev window's own data (1,222 coins, 24 h of chain events)
// and the live dev leaderboard:
//
//   - The median coin never leaves its creation price: last/first price is
//     1.00 at the 75th percentile, while the max/first multiple is 1.33 at
//     the median and 2.03 at the 75th. Coins pump, then dump back. Buying
//     the pump is negative EV (a confirmed >= 5 SOL first buy fills at a
//     median 1.97x creation and even with no stop and a +12.7% take-profit
//     the average trade loses 6.3%), buying the dip is negative EV (coins
//     that pumped >= 1.8x then retraced 30% keep bleeding to 0.80x the dip),
//     and holding is worst of all (median -62% to the end of the window).
//   - Default here: ride the pump with a pyramid and a trailing stop,
//     and wait for a completion. The leaderboard is full of it —
//     "Breakwater | Hold the high-water mark", "GENTLE PYRAMID RIDER V3",
//     "Dip-and-completion pyramiding paper sprint bot". The wide version
//     of that idea, measured on this window (0.3 SOL adds, -40% stop,
//     5,000-slot hold), lost 9.9 SOL with a 99.5% drawdown: the adds
//     kept feeding coins that were already dumping. Every completed coin
//     does close at 14.70x its creation price (the curve completes at
//     85 SOL of real reserves), but most complete within 7 trades of
//     creation — nobody can trade those — and the few that grind there
//     over hundreds of slots pull back 20-61% from their running peak
//     on the way. This bot keeps the pyramid and drops the waiting:
//     small adds, quick staged exits, 300 slots and out.
//   - The entry is sustained inflow with a crowd still arriving: a coin
//     whose last 100 trades carry >= 10 SOL of net buys, whose price rose
//     >= 10% over that window, that drew >= 55 distinct buyers in the
//     window, and where >= 15 of those buyers showed up in the last 25
//     trades. The 10 biggest runners in the dev window drew 51-71
//     distinct buyers in their first 100 trades; the median coin drew 43.
//     The 55-buyer filter lifts the win rate from 0.13 (ignition alone)
//     to ~0.30, and the 15-fresh-buyers check is the champion's beat:
//     a crowd that already left is just a number on a chart. The
//     ignition (first buy >= 5 SOL + confirming buy) stays OFF — it adds
//     coins and loses money on this window.
//   - The pyramid is modest and frequent: first stake 0.15 SOL, adds of
//     up to 0.20 SOL each time the price steps up 5% from the last buy
//     while the position is at or above cost and inflow is still coming
//     in, up to 0.45 SOL at cost per coin. Exits: half the position at
//     +10% over cost, the rest at +30%, a -15% stop, a trailing stop once
//     the peak passes +50%, and a 300-slot time exit. The median coin
//     sits at 0.69x 500 slots after entry, so the bot takes the first
//     10% and leaves.
//   - Who loses if this is right: the buyers who arrive after the 55.
//     The bot sells its first half at +10% into their buying. What
//     breaks it: 55 wallets on one keyboard. If one operator splits
//     into 55 wallets, the crowd is a costume and the bot buys his exit.
//     Picture it in two seconds: fifty-five strangers through one door
//     in a hundred trades, and the bot already in the doorway, selling
//     doormats.
//   - Fees set the floor. A round trip pays ~1.25% curve fees per side plus
//     0.000105 SOL of transaction fees, so a 0.05 SOL stake needs roughly
//     +3% just to break even; stakes below 0.01 SOL cannot count toward the
//     20-coin round-trip guardrail at all, so every entry is >= 0.01 SOL.
//   - Two harness mechanics shape the code. First, the 1%-of-real-reserve
//     buy cap reads chain-reported reserves, but the harness's true
//     reserves are lower after our own sells on the same mint, so buys are
//     sized at 90% of the reported cap and a mint whose buy was rejected
//     is not retried for 100 slots. Second, a sell whose quote-out exceeds
//     the curve's real SOL reserves is rejected whole, so exits sell in
//     chunks that fit inside 80% of the real reserves and skip the sale
//     when even the biggest fitting chunk would not cover its own
//     transaction fee (the harness writes such dust off at the end).
//
// Deterministic by construction: no clock, no environment reads, no
// randomness; iteration only over insertion-ordered maps fed by the batch
// stream, so the two grading runs agree byte for byte.

import type { Batch, Bot, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

export interface Params {
  /** 1 = ignition signal on, 0 = off. */
  ignitionOn: number;
  /** 1 = sustained-inflow signal on, 0 = off. */
  sustainedOn: number;
  /** Signal A (ignition): first trade must be a buy of at least this many SOL. */
  firstBuySol: number;
  /** Signal A: confirming buy of at least this many SOL. */
  followSol: number;
  /** Signal A: confirming buy must land within this many slots of the first trade. */
  followSlots: number;
  /** Signal A: never enter once the price is this far above creation. */
  maxUp: number;
  /** Signal A: never enter later than this many slots after creation. */
  maxEntryAge: number;
  /** Sustained inflow: trades in the rolling window. */
  susWindow: number;
  /** Sustained inflow: minimum trades seen before it may fire. */
  susMinTrades: number;
  /** Sustained inflow: net buy SOL over the window. */
  susMinNet: number;
  /** Sustained inflow: price must have risen at least this much over the window. */
  susMinUp: number;
  /** Sustained inflow: price now at least this share of the window's high. */
  susNearHigh: number;
  /** Sustained inflow: distinct buying wallets in the window (0 = off). */
  susMinBuyers: number;
  /** Sustained inflow: distinct buying wallets in the recent slice (0 = off). */
  susMinFreshBuyers: number;
  /** Sustained inflow: trades in the recent slice of the window. */
  susRecentTrades: number;
  /** Sustained inflow: net buy SOL over the recent slice (flow still coming in). */
  susRecentNet: number;
  /** Sustained inflow: curve real SOL must be at least this at decision time. */
  susMinRqSol: number;
  /** Entry: curve real SOL must be inside this band at decision time. */
  minRqSol: number;
  maxRqSol: number;
  /** SOL staked in one position at first entry (small: the pyramid does the work). */
  stakeSol: number;
  /** Smallest buy worth sending; also the guardrail's round-trip floor. */
  minBuySol: number;
  /** Slippage allowed on buys in bps; sells always go out wide open. */
  buySlipBps: number;
  /** Pyramid: each add buys at most this many SOL (the 1% reserve cap binds first). */
  addSol: number;
  /** Pyramid: add only once the price is this much above the last buy's price. */
  addStep: number;
  /** Pyramid: add only while the position's value is at least cost * (1 + addIfUp). */
  addIfUp: number;
  /** Pyramid: add only while net SOL over the last addNetTrades trades is at least this. */
  addNetSol: number;
  /** Pyramid: trades in the recent slice checked for addNetSol. */
  addNetTrades: number;
  /** Pyramid: add only while real SOL reserves grew this much since the last buy (0 = off). */
  addMinRqGrowth: number;
  /** Pyramid: most SOL at cost in one position (adds stop here). */
  maxPositionSol: number;
  /** Sell half the position once its value reaches cost * (1 + tp1). 0 = off. */
  tp1: number;
  /** Sell the rest once its value reaches cost * (1 + tp2). 0 = off. */
  tp2: number;
  /** Sell everything once its value falls to cost * (1 - stopLoss). */
  stopLoss: number;
  /** Trailing stop arms once the peak value reaches cost * (1 + trailArm). */
  trailArm: number;
  /** Then sell everything once value falls this far below the peak. */
  trail: number;
  /** Sell everything after this many slots held. */
  maxHold: number;
  /** Slots to wait after an exit before the same coin may be bought again. */
  cooldown: number;
  /** Most entries per coin over the run. */
  maxEntries: number;
  /** Most signal positions open at once (the rest of the cap is for probes). */
  maxMain: number;
  /** Most SOL at cost across all positions at once. */
  maxExposureSol: number;
  /** Guardrail pacing: target coins and fills over paceSecs of block time. */
  targetCoins: number;
  targetFills: number;
  paceSecs: number;
  /** Probe round-trip size in SOL. */
  probeSol: number;
  /** Most probes in flight at once. */
  maxProbes: number;
}

// Defaults: chosen from the dev-window analysis above, then tuned with the
// kit's local simulator (see STRATEGY.md for the sweep journal). The headline
// numbers on the dev window: +1.57 SOL net in the local simulator, 185 trips,
// 105 coins, max drawdown 6.6%, 0 rejected orders; the kit's own grade-local
// gives +2.02 SOL on the same commit.
export const DEFAULT_PARAMS: Params = {
  ignitionOn: 0,
  sustainedOn: 1,
  firstBuySol: 5,
  followSol: 0.5,
  followSlots: 5,
  maxUp: 0.3,
  maxEntryAge: 600,
  susWindow: 100,
  susMinTrades: 60,
  susMinNet: 10,
  susMinUp: 0.1,
  susNearHigh: 0.95,
  susRecentTrades: 25,
  susRecentNet: 1,
  susMinBuyers: 55,
  susMinFreshBuyers: 15,
  susMinRqSol: 2,
  minRqSol: 1,
  maxRqSol: 80,
  stakeSol: 0.15,
  minBuySol: 0.01,
  buySlipBps: 3000,
  addSol: 0.2,
  addStep: 0.05,
  addIfUp: 0,
  addNetSol: 0,
  addNetTrades: 25,
  addMinRqGrowth: 0,
  maxPositionSol: 0.45,
  tp1: 0.1,
  tp2: 0.3,
  stopLoss: 0.15,
  trailArm: 0.5,
  trail: 0.25,
  maxHold: 300,
  cooldown: 300,
  maxEntries: 2,
  maxMain: 5,
  maxExposureSol: 5,
  targetCoins: 25,
  targetFills: 240,
  paceSecs: 14400,
  probeSol: 0.01,
  maxProbes: 1,
};

const LAMPORTS = 1e9;
/** Curve fee on each side: protocol 95 bps + creator 30 bps. */
const CURVE_FEE = 0.0125;
const BPS_PER_UNIT = 10_000;
/**
 * Safety margin on the 1%-of-real-reserve buy cap. The shim's cap reads the
 * chain-reported reserves, but the harness's true reserves are lower after
 * our own sells on the same mint (each sell removes SOL from the curve), so
 * a buy sized at exactly the reported cap is rejected max_order_size.
 * Sizing at 90% absorbs that offset on every mint we re-enter.
 */
const BUY_CAP_MARGIN = 0.9;
/** Slots to stop retrying a mint whose buy was just rejected max_order_size. */
const REJECT_COOLDOWN = 100;
/**
 * SOL of cash never spent on buys. A sell pays its transaction fee from
 * cash, so a bot that deploys every lamport into positions can no longer
 * sell anything: every exit is rejected insufficient_cash and the positions
 * bleed to zero unsold. 0.05 SOL covers ~470 sell fees.
 */
const CASH_RESERVE_SOL = 0.05;

interface EarlyTrade {
  slot: number;
  buy: boolean;
  sol: number;
  price: number;
  user: string;
}

interface Tape {
  created: number | null;
  createPrice: number;
  /** Last susWindow trades (rolling); the sustained signal reads this window. */
  trades: EarlyTrade[];
  /** The coin's very first trade (the ignition signal reads the opening). */
  firstTrade: EarlyTrade | null;
  /** Slot of the confirming buy for signal A, or -1. */
  confirmSlot: number;
  entries: number;
  lastExit: number;
  /** Do not re-enter before this slot (after a max_order_size rejection). */
  blockedUntil: number;
}

interface Held {
  opened: number;
  peakValue: number;
  soldHalf: boolean;
  invested: number;
  exiting: boolean;
  filled: boolean;
  /** Do not attempt another sell before this slot (after a rejected sell). */
  nextRetry: number;
  /** Real SOL reserves when the last buy was decided (the reserve-growth add checks against this). */
  lastAddRq: number;
  /** Marginal price when the last buy was decided (the pyramid steps up from here). */
  lastAddPrice: number;
}

export function createStrategy(p: Params = DEFAULT_PARAMS): Bot {
  const tapes = new Map<Pubkey, Tape>();
  const held = new Map<Pubkey, Held>();
  /** Probe round trips in flight, by mint: false while buying, true once selling. */
  const probes = new Map<Pubkey, boolean>();
  /** The bot's own filled orders and the coins they were on (harness closes excluded). */
  let myFills = 0;
  const myCoins = new Set<Pubkey>();
  let firstTime: number | null = null;
  let lastTime: number | null = null;

  const tapeOf = (mint: Pubkey): Tape => {
    let t = tapes.get(mint);
    if (t === undefined) {
      t = { created: null, createPrice: 0, trades: [], firstTrade: null, confirmSlot: -1, entries: 0, lastExit: -1e12, blockedUntil: -1 };
      tapes.set(mint, t);
    }
    return t;
  };

  /** Net value (SOL) of selling `tokens` now, curve and tx fees deducted. */
  const sellValue = (state: BotState, batch: Batch, mint: Pubkey, tokens: bigint): number => {
    const curve = state.curves.get(mint);
    if (curve === undefined) return 0;
    let vq: number;
    let vt: number;
    const mk = batch.marks.find((m) => m.mint === mint);
    if (mk !== undefined) {
      vq = Number(mk.virtual_quote_reserves);
      vt = Number(mk.virtual_token_reserves);
    } else {
      vq = Number(curve.virtual_quote_reserves);
      vt = Number(curve.virtual_token_reserves);
    }
    const t = Number(tokens);
    if (vt + t <= 0 || vq <= 0) return 0;
    const tx = Number(state.txFeeLamports()) / LAMPORTS;
    return ((t * vq) / (vt + t) / LAMPORTS) * (1 - CURVE_FEE) - tx;
  };

  /**
   * Largest token chunk whose sale stays inside the curve's real SOL
   * reserves. A sell whose quote-out exceeds the real reserve is rejected
   * whole (max_order_size) and the position can never drain: coins that
   * dump to near-zero real reserves reject every full sell, forever. So an
   * exit sells min(remaining, chunk) each batch until the position is
   * empty, and sells nothing when even the biggest fitting chunk would not
   * cover its own transaction fee (the harness writes such dust off at the
   * end instead). Reserves come from the batch marks when present: they are
   * the offset-adjusted reserves the harness actually trades against.
   */
  const sellChunk = (state: BotState, batch: Batch, mint: Pubkey, tokens: bigint): bigint => {
    const curve = state.curves.get(mint);
    if (curve === undefined || tokens <= 0n) return 0n;
    let vq: bigint;
    let vt: bigint;
    let rq: bigint;
    const mk = batch.marks.find((m) => m.mint === mint);
    if (mk !== undefined) {
      vq = BigInt(mk.virtual_quote_reserves);
      vt = BigInt(mk.virtual_token_reserves);
      rq = BigInt(mk.real_quote_reserves);
    } else {
      vq = curve.virtual_quote_reserves;
      vt = curve.virtual_token_reserves;
      rq = curve.real_quote_reserves;
    }
    if (rq <= 0n || vq <= 0n || vt <= 0n) return 0n;
    const txFee = state.txFeeLamports();
    const qFull = (tokens * vq) / (vt + tokens);
    const qTarget = (rq * 8n) / 10n;
    let chunk: bigint;
    if (qFull <= qTarget) {
      chunk = tokens;
    } else {
      if (vq <= qTarget) return 0n;
      const t = (qTarget * vt) / (vq - qTarget);
      chunk = t > tokens ? tokens : t;
    }
    if (chunk <= 0n) return 0n;
    const q = (chunk * vq) / (vt + chunk);
    const net = q - (q * 125n) / 10_000n - txFee;
    return net > 0n ? chunk : 0n;
  };

  /** Signal A: a big first buy, confirmed by a second buy shortly after. */
  const ignition = (t: Tape): boolean => {
    if (p.ignitionOn !== 1) return false;
    if (t.firstTrade === null || t.confirmSlot < 0) return false;
    return t.firstTrade.buy && t.firstTrade.sol >= p.firstBuySol;
  };

  /** Sustained inflow: the last susWindow trades carry real net demand and the price rose with it. */
  const sustained = (t: Tape, price: number): boolean => {
    if (p.sustainedOn !== 1) return false;
    const w = t.trades;
    if (w.length < p.susMinTrades) return false;
    let net = 0;
    let high = 0;
    let recentNet = 0;
    const startPrice = w[0]!.price;
    const recentFrom = w.length - p.susRecentTrades;
    const buyers = new Set<string>();
    const freshBuyers = new Set<string>();
    for (let i = 0; i < w.length; i++) {
      const tr = w[i]!;
      net += tr.buy ? tr.sol : -tr.sol;
      if (tr.price > high) high = tr.price;
      if (i >= recentFrom) recentNet += tr.buy ? tr.sol : -tr.sol;
      if (tr.buy) {
        buyers.add(tr.user);
        if (i >= recentFrom) freshBuyers.add(tr.user);
      }
    }
    if (net < p.susMinNet) return false;
    if (recentNet < p.susRecentNet) return false;
    if (p.susMinBuyers > 0 && buyers.size < p.susMinBuyers) return false;
    if (p.susMinFreshBuyers > 0 && freshBuyers.size < p.susMinFreshBuyers) return false;
    if (startPrice <= 0 || price < startPrice * (1 + p.susMinUp)) return false;
    if (price < high * p.susNearHigh) return false;
    return true;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const touched = new Set<Pubkey>();
      for (const f of batch.fills) {
        if (f.status === 'filled' && !f.client_id.startsWith('_')) {
          myFills++;
          myCoins.add(f.mint);
        }
        if (f.status === 'rejected' && f.reason === 'max_order_size' && f.side === 'buy') {
          // Our size read stale reserves; stop hammering this mint for a while.
          tapeOf(f.mint).blockedUntil = now + REJECT_COOLDOWN;
        }
        if (f.status === 'rejected' && f.reason === 'max_order_size' && f.side === 'sell') {
          // The curve cannot absorb the sale yet; back off instead of retrying every batch.
          const h = held.get(f.mint);
          if (h !== undefined) h.nextRetry = now + 500;
        }
      }
      for (const e of batch.events) {
        if (e.block_time !== null) {
          if (firstTime === null) firstTime = e.block_time;
          if (lastTime === null || e.block_time > lastTime) lastTime = e.block_time;
        }
        if (e.event === 'CreateEvent') {
          const t = tapeOf(e.mint);
          t.created = e.slot;
          t.createPrice = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
        } else if (e.event === 'TradeEvent') {
          const t = tapeOf(e.mint);
          const sol = Number(e.sol_amount) / LAMPORTS;
          const price = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
          const tr: EarlyTrade = { slot: e.slot, buy: e.is_buy, sol, price, user: e.user };
          if (t.firstTrade === null) t.firstTrade = tr;
          // Signal A confirmation: a buy of followSol or more, close after a big first buy.
          if (t.confirmSlot < 0 && e.is_buy && sol >= p.followSol && t.firstTrade.buy) {
            const first = t.firstTrade;
            if (first.sol >= p.firstBuySol && e.slot - first.slot <= p.followSlots) {
              t.confirmSlot = e.slot;
            }
          }
          t.trades.push(tr);
          if (t.trades.length > p.susWindow) t.trades.splice(0, t.trades.length - p.susWindow);
          touched.add(e.mint);
        }
      }
      const pendingByMint = new Map<Pubkey, number>();
      for (const po of state.pending.values()) pendingByMint.set(po.order.mint, (pendingByMint.get(po.order.mint) ?? 0) + 1);

      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      const tx = Number(state.txFeeLamports()) / LAMPORTS;

      // Exits first: staged take-profits, stop, trailing stop, time exit.
      for (const [mint, h] of held) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) {
            held.delete(mint);
            const t = tapeOf(mint);
            if (h.filled) t.lastExit = now;
            else t.entries--;
          }
          continue;
        }
        h.filled = true;
        if (curve === undefined || curve.complete) continue;
        const value = sellValue(state, batch, mint, pos.token_amount);
        const cost = Number(pos.cost_lamports) / LAMPORTS;
        if (cost <= 0 || value <= 0) continue;
        if (value > h.peakValue) h.peakValue = value;
        if (now < h.nextRetry) continue;
        const hasSellPending = [...state.pending.values()].some(
          (po) => po.order.mint === mint && po.order.side === 'sell',
        );
        if (hasSellPending) continue;
        if (orders.length >= cap) break;
        if (!h.soldHalf && p.tp1 > 0 && value >= cost * (1 + p.tp1)) {
          // Take half off at TP1; the rest rides to TP2 / the trailing stop.
          const half = pos.token_amount / 2n;
          const chunk = sellChunk(state, batch, mint, half);
          if (chunk > 0n) {
            orders.push({ side: 'sell', mint, token_amount: chunk, max_slippage_bps: 10_000 });
            h.soldHalf = true;
            continue;
          }
        }
        let exit = h.exiting;
        if (!exit && h.soldHalf && p.tp2 > 0 && value >= cost * (1 + p.tp2)) exit = true;
        if (!exit && value <= cost * (1 - p.stopLoss)) exit = true;
        if (!exit && h.peakValue >= cost * (1 + p.trailArm) && value <= h.peakValue * (1 - p.trail)) exit = true;
        if (!exit && now - h.opened > p.maxHold) exit = true;
        if (!exit) continue;
        h.exiting = true;
        const chunk = sellChunk(state, batch, mint, pos.token_amount);
        if (chunk <= 0n) continue;
        orders.push({ side: 'sell', mint, token_amount: chunk, max_slippage_bps: 10_000 });
      }

      // Probe round trips: sell the whole probe as soon as its buy has landed.
      for (const [mint, selling] of probes) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) probes.delete(mint);
          continue;
        }
        if (curve === undefined || curve.complete || pendingByMint.has(mint)) continue;
        if (orders.length >= cap) break;
        const chunk = sellChunk(state, batch, mint, pos.token_amount);
        if (chunk <= 0n) continue;
        orders.push({ side: 'sell', mint, token_amount: chunk, max_slippage_bps: 10_000 });
        if (!selling) probes.set(mint, true);
      }

      // Entries on the coins that traded in this batch.
      let free = Number(state.freeCashLamports()) / LAMPORTS;
      let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
      let mainLeft = p.maxMain - held.size;
      let exposure = 0;
      for (const [mint, h] of held) {
        const c = state.positions.get(mint)?.cost_lamports;
        exposure += c !== undefined ? Number(c) / LAMPORTS : h.invested;
      }
      for (const mint of touched) {
        if (orders.length >= cap) break;
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (pendingByMint.has(mint) || probes.has(mint) || held.has(mint)) continue;
        if (slotsLeft <= 0 || mainLeft <= 0) continue;
        const t = tapes.get(mint);
        if (t === undefined || t.created === null) continue;
        if (now < t.blockedUntil) continue;
        if (t.entries >= p.maxEntries || now - t.lastExit < p.cooldown) continue;
        const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
        const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
        if (rqSol < p.minRqSol || rqSol > p.maxRqSol) continue;
        // Sustained inflow: no age limit, but its own real-reserve floor.
        // Ignition: young coins only, never above maxUp over the creation price.
        let signal = false;
        if (rqSol >= p.susMinRqSol && sustained(t, price)) signal = true;
        if (
          !signal &&
          now - t.created <= p.maxEntryAge &&
          t.createPrice > 0 &&
          price <= t.createPrice * (1 + p.maxUp) &&
          ignition(t)
        ) {
          signal = true;
        }
        if (!signal) continue;
        const capSol = (Math.floor(Number(state.maxBuyLamports(mint))) / LAMPORTS) * BUY_CAP_MARGIN;
        let amount = Math.min(capSol, p.stakeSol, p.maxExposureSol - exposure);
        if (amount > free - tx - CASH_RESERVE_SOL) amount = free - tx - CASH_RESERVE_SOL;
        if (amount < p.minBuySol) continue;
        const lamports = BigInt(Math.floor(amount * LAMPORTS));
        orders.push({ side: 'buy', mint, quote_lamports: lamports, max_slippage_bps: p.buySlipBps });
        free -= amount + tx;
        exposure += amount;
        held.set(mint, { opened: now, peakValue: 0, soldHalf: false, invested: amount, exiting: false, filled: false, nextRetry: -1, lastAddPrice: price, lastAddRq: rqSol });
        t.entries++;
        slotsLeft--;
        mainLeft--;
      }

      // Pyramid adds: step into strength only. A winner's real reserves grow
      // with it, so the 1% size cap lets each add be bigger than the last;
      // a loser never gets a second buy. Adds stop at maxPositionSol at cost.
      for (const [mint, h] of held) {
        if (orders.length >= cap) break;
        if (h.exiting || !h.filled) continue;
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined || curve === undefined || curve.complete) continue;
        if (pendingByMint.has(mint)) continue;
        const cost = Number(pos.cost_lamports) / LAMPORTS;
        if (cost <= 0 || cost >= p.maxPositionSol) continue;
        const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
        if (price < h.lastAddPrice * (1 + p.addStep)) continue;
        const rqSol = Number(curve.real_quote_reserves) / LAMPORTS;
        if (p.addMinRqGrowth > 0 && rqSol < h.lastAddRq * (1 + p.addMinRqGrowth)) continue;
        const value = sellValue(state, batch, mint, pos.token_amount);
        if (value < cost * (1 + p.addIfUp)) continue;
        const t = tapes.get(mint);
        if (t !== undefined) {
          let recentNet = 0;
          const from = Math.max(0, t.trades.length - p.addNetTrades);
          for (let i = from; i < t.trades.length; i++) {
            const tr = t.trades[i]!;
            recentNet += tr.buy ? tr.sol : -tr.sol;
          }
          if (recentNet < p.addNetSol) continue;
        }
        const capSol = (Math.floor(Number(state.maxBuyLamports(mint))) / LAMPORTS) * BUY_CAP_MARGIN;
        let amount = Math.min(capSol, p.addSol, p.maxPositionSol - cost, p.maxExposureSol - exposure);
        if (amount > free - tx - CASH_RESERVE_SOL) amount = free - tx - CASH_RESERVE_SOL;
        if (amount < p.minBuySol) continue;
        const lamports = BigInt(Math.floor(amount * LAMPORTS));
        orders.push({ side: 'buy', mint, quote_lamports: lamports, max_slippage_bps: p.buySlipBps });
        free -= amount + tx;
        exposure += amount;
        h.invested += amount;
        h.lastAddPrice = price;
        h.lastAddRq = rqSol;
      }

      // Guardrail pacing: open a probe when fills or coins lag the pace.
      if (probes.size < p.maxProbes && slotsLeft > 0 && firstTime !== null && lastTime !== null) {
        const pace = Math.min(1, (lastTime - firstTime) / p.paceSecs);
        const needCoins = myCoins.size < Math.ceil(p.targetCoins * pace);
        const needFills = myFills < Math.ceil(p.targetFills * pace);
        if (needCoins || needFills) {
          const minRq = (p.probeSol * BPS_PER_UNIT) / state.hello.caps.max_order_bps_of_real_reserve;
          for (const mint of touched) {
            if (orders.length >= cap || probes.size >= p.maxProbes) break;
            if (held.has(mint) || probes.has(mint) || pendingByMint.has(mint) || state.positions.has(mint)) continue;
            const tape = tapes.get(mint);
            if (tape !== undefined && now < tape.blockedUntil) continue;
            if (needCoins && !needFills && myCoins.has(mint)) continue;
            const curve = state.curves.get(mint);
            if (curve === undefined || curve.complete) continue;
            if (Number(curve.real_quote_reserves) / LAMPORTS < minRq * 1.5) continue;
            if (free < p.probeSol + 2 * tx + CASH_RESERVE_SOL) break;
            orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(p.probeSol * LAMPORTS)), max_slippage_bps: p.buySlipBps });
            probes.set(mint, false);
            free -= p.probeSol + tx;
          }
        }
      }
      return orders;
    },
  };
}
