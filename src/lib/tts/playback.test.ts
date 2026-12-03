import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpeechPlayer, type SpeechToPlay } from "./playback";

class BrowserUtterance {
  lang = "";
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly text: string) {}
}

const publicSpeech: SpeechToPlay = {
  gameId: "game", seq: 0, playerId: 2, text: "我建议维持原队伍。", locale: "zh", cloudHandle: null,
};
const synthesize = vi.fn<(utterance: BrowserUtterance) => void>();
const request = vi.fn<typeof fetch>();
const cancel = vi.fn();
let player: SpeechPlayer;

beforeEach(() => {
  request.mockReset();
  synthesize.mockReset();
  cancel.mockReset();
  vi.stubGlobal("SpeechSynthesisUtterance", BrowserUtterance);
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("window", {
    AudioContext: class { async resume() {} },
    SpeechSynthesisUtterance: BrowserUtterance,
    speechSynthesis: { getVoices: () => [], speak: synthesize, cancel },
  });
  player = new SpeechPlayer();
  player.unlock();
});

afterEach(() => vi.unstubAllGlobals());

describe("browser speech fallback", () => {
  it("reads public text in the game language after a cloud error", async () => {
    request.mockResolvedValue(new Response(null, { status: 502 }));
    synthesize.mockImplementation((utterance) => {
      utterance.onstart?.();
      utterance.onend?.();
    });
    const onPlaying = vi.fn();
    expect(await player.play(publicSpeech, new AbortController().signal, onPlaying)).toBe(true);
    expect(synthesize).toHaveBeenCalledWith(expect.objectContaining({ text: publicSpeech.text, lang: "zh-CN" }));
    expect(onPlaying).toHaveBeenCalledOnce();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("returns control to the game when the browser cannot speak", async () => {
    request.mockResolvedValue(new Response(null, { status: 204 }));
    synthesize.mockImplementation((utterance) => utterance.onerror?.());
    const onPlaying = vi.fn();
    expect(await player.play(publicSpeech, new AbortController().signal, onPlaying)).toBe(false);
    expect(onPlaying).not.toHaveBeenCalled();
  });

  it("does not speak a late cloud result after the line has been skipped", async () => {
    const reply = Promise.withResolvers<Response>();
    request.mockReturnValue(reply.promise);
    const controller = new AbortController();
    const onPlaying = vi.fn();
    const playing = player.play(publicSpeech, controller.signal, onPlaying);
    controller.abort();
    reply.resolve(new Response(null, { status: 502 }));
    expect(await playing).toBe(false);
    expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(synthesize).not.toHaveBeenCalled();
    expect(onPlaying).not.toHaveBeenCalled();
  });
});
