export const MAX_TTS_TEXT_LENGTH = 1200;

const VOICES = ["longanlingxin", "longanlufeng"] as const;
const RATES = [0.98, 1.04, 0.94, 1.08, 1] as const;
const PITCHES = [1, 0.93, 1.09, 0.98, 1.04] as const;

export function seatVoice(playerId: number) {
  const variant = Math.floor(playerId / VOICES.length) % RATES.length;
  return {
    voice: VOICES[playerId % VOICES.length]!,
    rate: RATES[variant]!,
    pitch: PITCHES[variant]!,
  };
}
