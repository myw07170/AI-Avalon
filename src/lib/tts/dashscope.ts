import { randomUUID } from "node:crypto";
import WebSocket from "ws";
import { seatVoice } from "./voice";

const MODEL = "qwen-audio-3.0-tts-plus";
const TIMEOUT_MS = 12_000;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const INFERENCE_PATH = "/api-ws/v1/inference";

export interface TtsConfig {
  endpoint: string;
  apiKey: string;
}

export function readTtsConfig(): TtsConfig | null {
  const apiKey = process.env.AVALON_TTS_API_KEY?.trim();
  if (!apiKey) return null;
  if (apiKey.startsWith("sk-sp-")) {
    console.warn("[tts] AVALON_TTS_API_KEY is a Token Plan key. Configure a pay-as-you-go API key for the voice provider.");
    return null;
  }

  const provider = process.env.AVALON_TTS_PROVIDER?.trim() || "dashscope";
  if (provider !== "qwencloud" && provider !== "dashscope") return null;

  const defaultRegion = provider === "qwencloud" ? "ap-southeast-1" : "cn-beijing";
  const region = process.env.AVALON_TTS_REGION?.trim() || defaultRegion;
  if (region !== "cn-beijing" && region !== "ap-southeast-1") return null;

  if (provider === "qwencloud") {
    return { endpoint: `wss://${region}.maas.qwencloudapi.com${INFERENCE_PATH}`, apiKey };
  }

  const workspace = process.env.AVALON_TTS_WORKSPACE_ID?.trim();
  if (!workspace || !/^[a-z0-9-]+$/.test(workspace)) return null;

  return { endpoint: `wss://${workspace}.${region}.maas.aliyuncs.com${INFERENCE_PATH}`, apiKey };
}

export function synthesizeSpeech(
  config: TtsConfig,
  speech: { text: string; avatarSeed: number; playerId: number },
  signal: AbortSignal,
  timeoutMs = TIMEOUT_MS,
): Promise<Uint8Array<ArrayBuffer>> {
  if (signal.aborted) return Promise.reject(signal.reason);
  const { gender, rate, pitch } = seatVoice(speech);

  return new Promise((resolve, reject) => {
    const taskId = randomUUID();
    const socket = new WebSocket(config.endpoint, {
      headers: { Authorization: `Bearer ${config.apiKey}` },
      handshakeTimeout: timeoutMs,
      maxPayload: MAX_AUDIO_BYTES,
      perMessageDeflate: false,
    });
    const chunks: Buffer[] = [];
    let bytes = 0;
    let started = false;
    let settled = false;

    function finish(error?: unknown) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (error || bytes === 0) {
        socket.terminate();
        reject(error ?? new Error("TTS returned empty audio"));
      } else {
        socket.close();
        resolve(new Uint8Array(Buffer.concat(chunks, bytes)));
      }
    }

    const abort = () => finish(signal.reason ?? new Error("TTS cancelled"));
    const timer = setTimeout(() => finish(new Error("TTS timed out")), timeoutMs);
    signal.addEventListener("abort", abort, { once: true });

    function send(action: string, payload: object) {
      socket.send(JSON.stringify({
        header: { action, task_id: taskId, streaming: "duplex" },
        payload,
      }), (error) => {
        if (error) finish(error);
      });
    }

    socket.on("open", () => {
      if (settled) return;
      send("run-task", {
        task_group: "audio",
        task: "tts",
        function: "SpeechSynthesizer",
        model: MODEL,
        parameters: {
          text_type: "PlainText",
          voice: gender === "male" ? "longanlufeng" : "longanlingxin",
          rate,
          pitch,
          format: "mp3",
          sample_rate: 22050,
        },
        input: {},
      });
    });
    socket.on("message", (data, binary) => {
      if (settled) return;
      const frame = Buffer.isBuffer(data) ? data : Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data);
      if (binary) {
        if (!started || bytes + frame.length > MAX_AUDIO_BYTES) {
          finish(new Error("Invalid TTS audio frame"));
          return;
        }
        bytes += frame.length;
        chunks.push(frame);
        return;
      }

      try {
        const { header } = JSON.parse(frame.toString("utf8"));
        if (header?.task_id !== taskId) return;
        if (header.event === "task-started" && !started) {
          started = true;
          send("continue-task", { input: { text: speech.text } });
          send("finish-task", { input: {} });
        } else if (header.event === "task-finished") {
          finish();
        } else if (header.event === "task-failed") {
          finish(new Error("TTS provider rejected the task"));
        }
      } catch {
        finish(new Error("Invalid TTS provider message"));
      }
    });
    socket.on("error", (error) => finish(error));
    socket.on("close", () => finish(new Error("TTS connection closed before completion")));
  });
}
