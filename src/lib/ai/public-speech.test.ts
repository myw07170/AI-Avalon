import { describe, expect, it } from "vitest";
import type { Locale } from "@/i18n/locale";
import type { GameAction } from "../game/types";
import { limitAiSpeech } from "./public-speech";

const speech = (content: string) => ({ type: "SPEAK", playerId: 2, content } as const);
const proposal = (statement: string): GameAction => ({ type: "PROPOSE_TEAM", playerId: 1, team: [1, 2], statement });

describe("AI public speech limits", () => {
  it.each([
    { locale: "zh", action: speech, limit: 90 },
    { locale: "zh", action: proposal, limit: 110 },
    { locale: "en", action: speech, limit: 260 },
    { locale: "en", action: proposal, limit: 320 },
  ] satisfies { locale: Locale; action: (text: string) => GameAction; limit: number }[])(
    "keeps $locale speech up to $limit Unicode characters, including punctuation and spaces",
    ({ locale, action, limit }) => {
      const shorter = action("🙂".repeat(limit - 2) + " ?");
      expect(limitAiSpeech(shorter, locale)).toBe(shorter);
      const long = action("🙂".repeat(limit + 5));
      expect(limitAiSpeech(long, locale)).toEqual(action("🙂".repeat(limit - 1) + "…"));
    },
  );

  it.each([
    ["zh", "我支持这队。上轮没有失败票！", "仍然需要观察".repeat(80)],
    ["en", 'I trust Seat 3. She said, "I support them."', "We can reconsider after the vote ".repeat(16)],
  ] as const)("keeps the longest complete %s sentence prefix", (locale, firstSentences, tail) => {
    expect(limitAiSpeech(speech(`${firstSentences} ${tail}`), locale)).toEqual(speech(firstSentences));
  });

  it("ends an overlong first sentence at a clause or English word boundary", () => {
    const clause = "这队我先同意";
    expect(limitAiSpeech(speech(clause + "，" + "更多细节".repeat(30) + "。"), "zh"))
      .toEqual(speech(clause + "…"));
    expect(limitAiSpeech(speech(clause + "——" + "更多细节".repeat(30) + "。"), "zh"))
      .toEqual(speech(clause + "…"));

    const words = "I trust these seats because of the last result";
    expect(limitAiSpeech(speech(words + " " + "inconclusive".repeat(30) + "."), "en"))
      .toEqual(speech(words + "…"));
  });

  it("does not mistake a line break for the end of a sentence", () => {
    const start = "I trust Seat 2 because\n";
    const detail = "she was on the first mission and it passed";
    const text = start + detail + ", " + "other".repeat(100);
    expect(limitAiSpeech(speech(text), "en")).toEqual(speech(start + detail + "…"));
  });

  it("keeps reading past an English abbreviation within a sentence", () => {
    const first = "I can name a counterexample, e.g. Seat 2 was there when we passed.";
    const text = first + " More follow-up discussion ".repeat(30);
    expect(limitAiSpeech(speech(text), "en")).toEqual(speech(first));
  });

  it("keeps emoji sequences whole at a forced cut", () => {
    const prefix = "甲".repeat(88);
    const text = prefix + "👩‍👩‍👧‍👦".repeat(5);
    expect(limitAiSpeech(speech(text), "zh")).toEqual(speech(prefix + "…"));
  });
});
