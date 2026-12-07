import { createConfig, createGame, createRng, makePlaceholderPersonas, toPlayerView, toSpectatorView } from "../../src/lib/game";
import { createMockAiClient } from "../../src/lib/ai/mock";
import { runGame, type DecisionRecord } from "../../src/lib/ai/orchestrator";
import { createSavedReviewSnapshot } from "../../src/lib/reviews";

export async function reviewFixture(locale: "zh" | "en", spectator = false, noDecisions = false) {
  const rng = createRng(7);
  const state = createGame({ config: createConfig(9, { seed: 7 }), humanSeat: null, personas: makePlaceholderPersonas(9), rng });
  const decisions: DecisionRecord[] = [];
  const final = await runGame({ state, client: createMockAiClient(rng), rng, locale, hooks: { onDecision: (record) => { decisions.push(record); } } });
  const view = spectator ? toSpectatorView(final) : toPlayerView(final, 0);
  return createSavedReviewSnapshot({ view, decisions: noDecisions ? [] : decisions, avatarSeed: 17 })!;
}
