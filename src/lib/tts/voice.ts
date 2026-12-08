import { SEAT_PORTRAIT_GENDERS, seatPortraitIndex } from "../seat-avatar";

export const MAX_TTS_TEXT_LENGTH = 1200;

// [rate, pitch] follows each portrait across seats and restored games.
const PORTRAIT_TUNING = [
  [0.98, 1], [0.98, 1], [1.04, 0.93], [1.04, 0.93], [0.94, 0.92],
  [1.08, 0.98], [0.94, 1.09], [1, 1.04], [1.08, 0.98], [1.04, 1.09],
] as const;

export function seatVoice({ avatarSeed, playerId }: { avatarSeed: number; playerId: number }) {
  const index = seatPortraitIndex(avatarSeed, playerId);
  const [rate, pitch] = PORTRAIT_TUNING[index]!;
  return { gender: SEAT_PORTRAIT_GENDERS[index]!, rate, pitch };
}
