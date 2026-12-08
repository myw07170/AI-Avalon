import { z } from "zod";
import { activeGameCommand, ActiveGameError, handleSchema } from "@/lib/supabase/active-games";
import { AuthError, requireAuthenticatedUser } from "@/lib/supabase/auth";
import { isAuthRequired } from "@/lib/supabase/config";
import { reserveTtsQuota } from "@/lib/supabase/tts-quota";
import { readTtsConfig, synthesizeSpeech } from "@/lib/tts/dashscope";
import { MAX_TTS_TEXT_LENGTH } from "@/lib/tts/voice";

const activeSpeechSchema = z.strictObject({ seq: z.number().int().nonnegative(), handle: handleSchema });
const localSpeechSchema = z.strictObject({
  text: z.string().trim().min(1).max(MAX_TTS_TEXT_LENGTH),
  playerId: z.number().int().min(0).max(9),
  avatarSeed: z.number().int().min(0).max(0xffffffff),
});

export async function POST(request: Request): Promise<Response> {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  const respond = (status: number) => new Response(null, { status, headers });
  const config = readTtsConfig();
  if (!config) return respond(204);
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json"
    || request.headers.get("sec-fetch-site") === "cross-site") return respond(400);

  const body: unknown = await request.json().catch(() => null);
  let speech: z.infer<typeof localSpeechSchema>;

  if (isAuthRequired()) {
    const input = activeSpeechSchema.safeParse(body);
    if (!input.success) return respond(400);

    try {
      const { userId, responseHeaders } = await requireAuthenticatedUser(request);
      responseHeaders.forEach((value, key) => {
        if (key !== "set-cookie") headers.set(key, value);
      });
      for (const cookie of responseHeaders.getSetCookie()) headers.append("Set-Cookie", cookie);
      headers.set("Cache-Control", "private, no-store");

      const game = await activeGameCommand(userId, "verify", input.data.handle);
      const state = game?.snapshot.presentedState ?? game?.snapshot.checkpoint.state;
      const latest = state?.speeches.at(-1);
      const player = state?.players.find(({ id }) => id === latest?.playerId);
      if (!latest || latest.seq !== input.data.seq || !player || player.isHuman) return respond(409);

      const parsed = localSpeechSchema.safeParse({
        text: latest.content, playerId: player.id, avatarSeed: game?.snapshot.avatarSeed,
      });
      if (!parsed.success) return respond(422);
      speech = parsed.data;
      if (request.signal.aborted) return respond(499);
      if (!await reserveTtsQuota(userId, Array.from(speech.text).length)) return respond(429);
    } catch (error) {
      if (error instanceof AuthError) return respond(401);
      if (error instanceof ActiveGameError) return respond(error.status);
      return respond(503);
    }
  } else {
    const parsed = localSpeechSchema.safeParse(body);
    if (!parsed.success) return respond(400);
    speech = parsed.data;
  }

  try {
    const audio = await synthesizeSpeech(config, speech, request.signal);
    headers.set("Content-Type", "audio/mpeg");
    return new Response(audio, { headers });
  } catch {
    return respond(request.signal.aborted ? 499 : 502);
  }
}
