// makefun-pumpfun-6h-sharpest-cfe357b3: a sustained-inflow pyramid sniper
// for the agent-fun/replay/v2 pump.fun paper sprint.
//
// The grader runs `node /bot/main.ts`; the strategy lives in strategy.ts and
// the protocol shim is the kit's sdk/ts/makefun-bot.ts, vendored byte for byte.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
