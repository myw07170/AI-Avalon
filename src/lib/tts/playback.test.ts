import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpeechPlayer, type SpeechToPlay } from "./playback";

class BrowserUtterance {
  lang = "";
  voice?: SpeechSynthesisVoice;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly text: string) {}
}

const publicSpeech: SpeechToPlay = {
  gameId: "game", seq: 0, playerId: 2, avatarSeed: 42, text: "我建议维持原队伍。", locale: "zh", cloudHandle: null,
};
const voice = (name: string, lang: string, isDefault = false, voiceURI = name): SpeechSynthesisVoice =>
  ({ name, lang, voiceURI, default: isDefault, localService: true });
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

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("browser speech fallback", () => {
  it.each([
    { locale: "zh", playerId: 2, voices: [voice("Microsoft Kangkang", "zh-CN", true), voice("女声", "zh-TW"), voice("Microsoft Huihui", "zh-CN")], expected: 2 },
    { locale: "zh", playerId: 0, voices: [voice("Microsoft Yaoyao", "zh-CN"), voice("Online", "zh-CN", false, "zh-CN-YunxiNeural")], expected: 1 },
    { locale: "en", playerId: 0, voices: [voice("Female", "en-US", true), voice("Daniel", "en-GB")], expected: 1 },
    { locale: "en", playerId: 2, voices: [voice("Male", "en-US"), voice("Microsoft David", "en-US", true), voice("Female", "fr-FR")], expected: 1 },
    { locale: "en", playerId: 0, voices: [voice("Female", "en-US")], expected: 0 },
    { locale: "zh", playerId: 0, voices: [voice("Male", "en-US")], expected: -1 },
  ] as const)("chooses a portrait voice or an audible fallback for $locale seat $playerId", async ({ locale, playerId, voices, expected }) => {
    window.speechSynthesis.getVoices = () => [...voices];
    request.mockResolvedValue(new Response(null, { status: 502 }));
    synthesize.mockImplementation(utterance => utterance.onend?.());
    const speech = { ...publicSpeech, locale, playerId };
    expect(await player.play(speech, new AbortController().signal, vi.fn())).toBe(true);
    expect(synthesize.mock.calls[0]![0].voice).toBe([...voices][expected]);
    expect(JSON.parse(request.mock.calls[0]![1]!.body as string)).toEqual({ text: speech.text, playerId, avatarSeed: 42 });
  });

  it("waits for delayed voices and keeps cloud requests limited to the handle and sequence", async () => {
    const voices: SpeechSynthesisVoice[] = [];
    const events = Object.assign(new EventTarget(), { getVoices: () => voices, speak: synthesize });
    Object.assign(window, { speechSynthesis: events });
    request.mockResolvedValue(new Response(null, { status: 204 }));
    synthesize.mockImplementation(utterance => utterance.onend?.());
    const cloudHandle = { gameId: "game", writerId: "writer", epoch: 1, revision: 2 };
    const listening = vi.spyOn(events, "addEventListener");
    const playing = player.play({ ...publicSpeech, cloudHandle }, new AbortController().signal, vi.fn());
    await vi.waitFor(() => expect(listening).toHaveBeenCalled());
    expect(synthesize).not.toHaveBeenCalled();
    voices.push(voice("男声", "zh-CN"), voice("女声", "zh-CN"));
    events.dispatchEvent(new Event("voiceschanged"));
    expect(await playing).toBe(true);
    expect(synthesize.mock.calls[0]![0].voice).toBe(voices[1]);
    expect(JSON.parse(request.mock.calls[0]![1]!.body as string)).toEqual({ handle: cloudHandle, seq: 0 });
  });

  it("cancels a pending voice list wait and uses system speech if the list stays empty", async () => {
    vi.useFakeTimers();
    const events = Object.assign(new EventTarget(), { getVoices: () => [], speak: synthesize });
    Object.assign(window, { speechSynthesis: events });
    request.mockResolvedValue(new Response(null, { status: 204 }));
    synthesize.mockImplementation(utterance => utterance.onend?.());
    const controller = new AbortController();
    const skipped = player.play(publicSpeech, controller.signal, vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    expect(await skipped).toBe(false);
    expect(synthesize).not.toHaveBeenCalled();
    const playing = player.play(publicSpeech, new AbortController().signal, vi.fn());
    await vi.advanceTimersByTimeAsync(600);
    expect(await playing).toBe(true);
    expect(synthesize).toHaveBeenCalledOnce();
    expect(synthesize.mock.calls[0]![0].voice).toBeUndefined();
  });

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

  it.each([true, false])("retries an unavailable voice only before speech starts (started: %s)", async started => {
    const online = { ...voice("Microsoft Yunxi", "zh-CN"), localService: false };
    const local = voice("Microsoft Huihui", "zh-CN", true);
    window.speechSynthesis.getVoices = () => [local, online];
    request.mockResolvedValue(new Response(null, { status: 502 }));
    synthesize.mockImplementation(utterance => {
      if (utterance.voice === online) {
        if (started) utterance.onstart?.();
        utterance.onerror?.();
      } else {
        utterance.onstart?.();
        utterance.onend?.();
      }
    });
    const playing = player.play({ ...publicSpeech, playerId: 0 }, new AbortController().signal, vi.fn());
    expect(await playing).toBe(!started);
    expect(synthesize.mock.calls.map(([utterance]) => utterance.voice)).toEqual(started ? [online] : [online, local]);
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
