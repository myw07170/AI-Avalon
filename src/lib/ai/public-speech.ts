import type { Locale } from "@/i18n/locale";
import type { GameAction } from "../game/types";

const limits = {
  zh: { discussion: 90, proposal: 110 },
  en: { discussion: 260, proposal: 320 },
} as const;

function lastMatchEnd(text: string, pattern: RegExp, limit: number): number {
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    const next = match.index + match[0].length;
    if (next > limit) break;
    end = next;
  }
  return end;
}

function lastSegmentEnd(
  text: string,
  locale: Locale,
  granularity: "sentence" | "word" | "grapheme",
  limit: number,
): number {
  let end = 0;
  for (const { index, segment, isWordLike } of new Intl.Segmenter(locale, { granularity }).segment(text)) {
    const retained = granularity === "sentence" ? segment.trimEnd() : segment;
    const next = index + retained.length;
    if (next > limit) break;
    if (granularity === "word" && !isWordLike) continue;
    if (granularity === "sentence") {
      // Line breaks and abbreviations can both create segments mid-sentence.
      if (!/[。！？.!?…][”’」』）】"')\]]*$/u.test(retained)) continue;
      if (locale === "en" && /\b(?:e\.g|i\.e|Mr|Mrs|Ms|Dr|Prof|vs)\.$/iu.test(retained)) continue;
    }
    end = next;
  }
  return end;
}

/** Count Unicode code points, including spacing, punctuation and the ellipsis. */
function clipSpeech(text: string, locale: Locale, limit: number): string {
  const characters = Array.from(text);
  if (characters.length <= limit) return text;

  const hasSegmenter = typeof Intl.Segmenter === "function";
  const prefix = characters.slice(0, limit).join("");
  const sentenceEnd = hasSegmenter
    ? lastSegmentEnd(text, locale, "sentence", prefix.length)
    // Older browsers can still keep sentences that end in familiar punctuation.
    : lastMatchEnd(text, /[。！？]+[”’」』）】"')\]]*|[.!?]+[”’"')\]]*(?=\s|$)/gu, prefix.length);
  if (sentenceEnd > 0) return text.slice(0, sentenceEnd);

  const ellipsis = "…";
  const shortened = characters.slice(0, limit - 1).join("");
  const clauseEnd = lastMatchEnd(text, /[，、；：]|[,;:](?=\s)|—+/gu, shortened.length);
  if (clauseEnd > 0) return text.slice(0, clauseEnd).replace(/[，、；：,;:—]+$/u, "").trimEnd() + ellipsis;

  if (locale === "en") {
    const wordEnd = hasSegmenter
      ? lastSegmentEnd(text, locale, "word", shortened.length)
      : lastMatchEnd(text, /\S+/gu, shortened.length);
    if (wordEnd > 0) return text.slice(0, wordEnd) + ellipsis;
  }

  const end = hasSegmenter ? lastSegmentEnd(text, locale, "grapheme", shortened.length) : shortened.length;
  return text.slice(0, end).trimEnd() + ellipsis;
}

/** The caller supplies only AI actions that are about to enter the game. */
export function limitAiSpeech(action: GameAction, locale: Locale): GameAction {
  switch (action.type) {
    case "SPEAK": {
      const content = clipSpeech(action.content, locale, limits[locale].discussion);
      return content === action.content ? action : { ...action, content };
    }
    case "PROPOSE_TEAM": {
      const statement = clipSpeech(action.statement, locale, limits[locale].proposal);
      return statement === action.statement ? action : { ...action, statement };
    }
    default:
      return action;
  }
}
