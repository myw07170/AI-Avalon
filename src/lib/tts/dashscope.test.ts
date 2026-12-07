import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocketServer } from "ws";
import { seatPortraitIndex } from "../seat-avatar";
import { synthesizeSpeech } from "./dashscope";

let server: WebSocketServer;
let endpoint: string;

beforeEach(async () => {
  server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not bind");
  endpoint = `ws://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  for (const socket of server.clients) socket.terminate();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("DashScope speech synthesis", () => {
  it("authenticates, sends one public utterance, and combines MP3 frames in order", async () => {
    const commands: Array<{ header: { action: string; task_id: string }; payload: unknown }> = [];
    let authorization: string | undefined;
    server.on("connection", (socket, request) => {
      authorization = request.headers.authorization;
      socket.on("message", (data) => {
        const command = JSON.parse(data.toString());
        commands.push(command);
        const event = (name: string) => socket.send(JSON.stringify({
          header: { task_id: command.header.task_id, event: name },
        }));
        if (command.header.action === "run-task") event("task-started");
        if (command.header.action === "finish-task") {
          socket.send(Buffer.from([1, 2]));
          event("result-generated");
          socket.send(Buffer.from([3, 4]));
          event("task-finished");
        }
      });
    });

    const speech = { text: "这支队伍可以试一试。", avatarSeed: 42, playerId: 1 };
    const audio = await synthesizeSpeech({ endpoint, apiKey: "test-key" }, speech, new AbortController().signal);
    expect(authorization).toBe("Bearer test-key");
    expect(commands.map(({ header }) => header.action)).toEqual(["run-task", "continue-task", "finish-task"]);
    expect(new Set(commands.map(({ header }) => header.task_id)).size).toBe(1);
    expect(commands[0]?.payload).toMatchObject({
      model: "qwen-audio-3.0-tts-plus",
      parameters: { voice: "longanlufeng", format: "mp3", text_type: "PlainText" },
    });
    expect(commands[1]?.payload).toEqual({ input: { text: "这支队伍可以试一试。" } });
    expect([...audio]).toEqual([1, 2, 3, 4]);
  });

  it("keeps the same voice and tuning for each public portrait across shuffled seats", async () => {
    const profiles = new Map<number, unknown>();
    let parameters: { voice: string; rate: number; pitch: number };
    server.on("connection", socket => socket.on("message", data => {
      const { header, payload } = JSON.parse(data.toString());
      if (header.action !== "run-task") return;
      parameters = payload.parameters;
      const event = (name: string) => socket.send(JSON.stringify({ header: { task_id: header.task_id, event: name } }));
      event("task-started");
      socket.send(Buffer.from([1]));
      event("task-finished");
    }));
    for (const avatarSeed of [0, 42, 0xffffffff]) {
      for (let playerId = 0; playerId < 10; playerId++) {
        const index = seatPortraitIndex(avatarSeed, playerId);
        const speech = { text: "Hello", avatarSeed, playerId };
        await synthesizeSpeech({ endpoint, apiKey: "test-key" }, speech, new AbortController().signal);
        const { voice, rate, pitch } = parameters!;
        expect(voice).toBe([1, 3, 6, 8].includes(index) ? "longanlingxin" : "longanlufeng");
        if (profiles.has(index)) expect({ voice, rate, pitch }).toEqual(profiles.get(index));
        profiles.set(index, { voice, rate, pitch });
      }
    }
    expect(profiles.size).toBe(10);
  });

  it("times out without a completion event", async () => {
    const task = synthesizeSpeech({ endpoint, apiKey: "test-key" }, { text: "Hello", avatarSeed: 0, playerId: 0 }, new AbortController().signal, 100);
    await expect(task).rejects.toThrow("TTS timed out");
  });

  it("closes the upstream connection when the request is cancelled", async () => {
    const controller = new AbortController();
    const disconnected = new Promise<void>((resolve) => {
      server.once("connection", (socket) => {
        socket.once("close", () => resolve());
        socket.once("message", () => controller.abort(new Error("skip")));
      });
    });
    const task = synthesizeSpeech({ endpoint, apiKey: "test-key" }, { text: "Hello", avatarSeed: 0, playerId: 0 }, controller.signal);
    await expect(task).rejects.toThrow("skip");
    await disconnected;
  });
});
