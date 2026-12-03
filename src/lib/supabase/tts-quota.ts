import { createSupabaseAdminClient } from "./route";

export async function reserveTtsQuota(userId: string, characters: number): Promise<boolean> {
  const { data, error } = await createSupabaseAdminClient().rpc("reserve_tts_quota", {
    p_user_id: userId,
    p_characters: characters,
  });
  if (error || typeof data !== "boolean") throw new Error("TTS quota unavailable");
  return data;
}
