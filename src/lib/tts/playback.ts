import type { Locale } from "@/i18n/locale";
import type { ActiveGameHandle } from "@/lib/active-game/snapshot";
import { withAbort } from "@/lib/ai/abort";
import { MAX_TTS_TEXT_LENGTH, seatVoice } from "./voice";

export const VOICE_STORAGE_KEY = "avalon.aiVoice";

export interface SpeechToPlay {
  gameId: string;
  seq: number;
  playerId: number;
  avatarSeed: number;
  text: string;
  locale: Locale;
  /** Required for cloud saves. Local games send only the public speech. */
  cloudHandle: ActiveGameHandle | null;
}

type Playback = {
  start: () => void;
  pause: () => void;
  resume: () => void;
  release: (completed: boolean) => void;
};

const CLOUD_TIMEOUT_MS = 15_000;
const PLAYBACK_START_TIMEOUT_MS = 4_000;
const BROWSER_CHUNK_LENGTH = 160;
const VOICE_LIST_TIMEOUT_MS = 500;

// Web Speech has no standard gender field. Only use explicit labels or known voice IDs.
function browserVoiceGender(voice: SpeechSynthesisVoice) {
  const id = (voice.name + " " + voice.voiceURI).toLowerCase().replaceAll("_", "-");
  if (/\bfemale\b|女声|女性/u.test(id)) return "female";
  if (/\bmale\b|男声|男性/u.test(id)) return "male";
  if (/\b(huihui|yaoyao|tingting|xiaoxiao|xiaoyi|zira|jenny|aria|samantha|victoria)(neural)?\b/u.test(id)) return "female";
  if (/\b(kangkang|yunxi|yunjian|yunyang|david|mark|guy|ryan|daniel|alex)(neural)?\b/u.test(id)) return "male";
}

function selectBrowserVoice(voices: SpeechSynthesisVoice[], lang: string, gender: "male" | "female") {
  const language = lang.split("-")[0];
  const locale = (voice: SpeechSynthesisVoice) => voice.lang.toLowerCase().replaceAll("_", "-");
  const regional = (voice: SpeechSynthesisVoice) => locale(voice) === lang.toLowerCase();
  const candidates = voices.filter(voice => locale(voice).split("-")[0] === language)
    .sort((a, b) => a.voiceURI.localeCompare(b.voiceURI));
  const matching = candidates.filter(voice => browserVoiceGender(voice) === gender);
  return matching.find(regional) ?? matching[0] ?? candidates.find(voice => voice.default)
    ?? candidates.find(regional) ?? candidates[0];
}

/** Some browsers populate getVoices asynchronously on first use. */
function waitForVoices(synthesis: SpeechSynthesis, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timeout = setTimeout(finish, VOICE_LIST_TIMEOUT_MS);
    function finish() {
      clearTimeout(timeout);
      synthesis.removeEventListener("voiceschanged", changed);
      signal.removeEventListener("abort", finish);
      resolve();
    }
    function changed() {
      if (synthesis.getVoices().length) finish();
    }
    synthesis.addEventListener("voiceschanged", changed);
    signal.addEventListener("abort", finish, { once: true });
  });
}

function browserChunks(text: string): string[] {
  const characters = Array.from(text);
  const chunks: string[] = [];
  for (let start = 0; start < characters.length;) {
    let end = Math.min(start + BROWSER_CHUNK_LENGTH, characters.length);
    if (end < characters.length) {
      for (let i = end - 1; i >= start + BROWSER_CHUNK_LENGTH / 2; i--) {
        if (/[\s。！？.!?,，；;]/u.test(characters[i]!)) {
          end = i + 1;
          break;
        }
      }
    }
    const chunk = characters.slice(start, end).join("").trim();
    if (chunk) chunks.push(chunk);
    start = end;
  }
  return chunks;
}

/** One player per store. The presentation driver plays one displayed speech at a time. */
export class SpeechPlayer {
  private context: AudioContext | null = null;
  private browserOnlyGame: string | null = null;
  private waitedForVoices = false;
  private paused = false;
  private changePause: ((paused: boolean) => void) | null = null;

  unlock() {
    try {
      if (typeof window.AudioContext !== "function") return;
      this.context ??= new window.AudioContext();
      if (!this.paused) void this.context.resume().catch(() => {});
    } catch {
      // Browser synthesis is available independently of Web Audio.
    }
  }

  close() {
    if (this.context) void this.context.close().catch(() => {});
    this.context = null;
  }

  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    this.changePause?.(paused);
  }

  async play(speech: SpeechToPlay, signal: AbortSignal, onPlaying: () => void): Promise<boolean> {
    if (signal.aborted) return false;
    if (this.context && speech.text.length <= MAX_TTS_TEXT_LENGTH && this.browserOnlyGame !== speech.gameId) {
      if (await this.playCloud(this.context, speech, signal, onPlaying)) return true;
    }
    if (signal.aborted) return false;

    const synthesis = window.speechSynthesis;
    if (!synthesis || typeof window.SpeechSynthesisUtterance !== "function") return false;
    const lang = speech.locale === "zh" ? "zh-CN" : "en-US";
    let voices = synthesis.getVoices();
    if (!voices.length && !this.waitedForVoices && typeof synthesis.addEventListener === "function") {
      await waitForVoices(synthesis, signal);
      if (signal.aborted) return false;
      this.waitedForVoices = true;
      voices = synthesis.getVoices();
    }
    const { gender, rate, pitch } = seatVoice(speech);
    let voice = selectBrowserVoice(voices, lang, gender);

    let beganSpeaking = false;
    const playChunk = (chunk: string) => {
      beganSpeaking = false;
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = voice?.lang ?? lang;
      if (voice) utterance.voice = voice;
      utterance.rate = rate;
      utterance.pitch = pitch;

      return this.waitForPlayback(signal, chunk.length * 450 + 5_000, onPlaying, (finish, began) => {
        utterance.onstart = () => {
          beganSpeaking = true;
          began();
        };
        utterance.onend = () => finish(true);
        utterance.onerror = () => finish(false);
        return {
          start: () => {
            if (synthesis.paused) synthesis.resume();
            synthesis.speak(utterance);
          },
          pause: () => synthesis.pause(),
          resume: () => synthesis.resume(),
          release: (completed) => {
            utterance.onstart = utterance.onend = utterance.onerror = null;
            if (!completed) synthesis.cancel();
          },
        };
      });
    };

    let retried = false;
    for (const chunk of browserChunks(speech.text)) {
      if (await playChunk(chunk)) continue;
      // An installed online voice can be listed but unavailable. Never repeat spoken text.
      if (signal.aborted || beganSpeaking || !voice || retried) return false;
      retried = true;
      voice = selectBrowserVoice(voices.filter(candidate => candidate.localService && candidate !== voice), lang, gender);
      if (!await playChunk(chunk)) return false;
    }
    return true;
  }

  private async playCloud(context: AudioContext, speech: SpeechToPlay, signal: AbortSignal, onPlaying: () => void) {
    const request = new AbortController();
    const abort = () => request.abort(signal.reason);
    const timeout = setTimeout(() => request.abort(), CLOUD_TIMEOUT_MS);
    signal.addEventListener("abort", abort, { once: true });
    let audio: AudioBuffer;
    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(speech.cloudHandle
          ? { handle: speech.cloudHandle, seq: speech.seq }
          : { playerId: speech.playerId, avatarSeed: speech.avatarSeed, text: speech.text }),
        signal: request.signal,
      });
      if (response.status === 204 || response.status === 429) this.browserOnlyGame = speech.gameId;
      if (!response.ok || !response.headers.get("content-type")?.startsWith("audio/mpeg")) return false;
      const bytes = await response.arrayBuffer();
      audio = await withAbort(request.signal, () => context.decodeAudioData(bytes));
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
    }

    if (signal.aborted) return false;
    const source = context.createBufferSource();
    source.buffer = audio;
    source.connect(context.destination);
    return this.waitForPlayback(signal, audio.duration * 1000 + 4_000, onPlaying, (finish, began) => {
      let started = false;
      let released = false;
      source.onended = () => finish(true);
      return {
        start: () => {
          void context.resume().then(() => {
            if (released) return;
            source.start();
            started = true;
            began();
          }).catch(() => finish(false));
        },
        pause: () => { void context.suspend().catch(() => finish(false)); },
        resume: () => { void context.resume().catch(() => finish(false)); },
        release: (completed) => {
          released = true;
          source.onended = null;
          if (started && !completed) source.stop();
          source.disconnect();
        },
      };
    });
  }

  /** Both speech APIs can fail without an ended event, including after tab suspension. */
  private waitForPlayback(
    signal: AbortSignal,
    durationMs: number,
    onPlaying: () => void,
    connect: (finish: (completed: boolean) => void, began: () => void) => Playback,
  ): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      let settled = false;
      let started = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let deadline = 0;
      let remaining = PLAYBACK_START_TIMEOUT_MS;
      const abort = () => finish(false);

      const arm = () => {
        clearTimeout(timer);
        deadline = Date.now() + remaining;
        timer = setTimeout(abort, remaining);
      };
      const playback = connect(finish, () => {
        if (settled) return;
        remaining = durationMs;
        if (!this.paused) arm();
        onPlaying();
      });

      function finish(completed: boolean) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        try { playback.release(completed); } catch { /* The media device may already be closed. */ }
        resolve(completed);
      }

      this.changePause = (paused) => {
        if (settled) return;
        try {
          if (paused) {
            if (started) {
              clearTimeout(timer);
              remaining = Math.max(0, deadline - Date.now());
              playback.pause();
            }
            return;
          }
          arm();
          if (started) {
            playback.resume();
          } else {
            started = true;
            playback.start();
          }
        } catch {
          finish(false);
        }
      };
      signal.addEventListener("abort", abort, { once: true });
      this.changePause(this.paused);
    }).then((completed) => {
      this.changePause = null;
      return completed;
    });
  }
}
