import type { AiErrorCode } from "@/lib/ai/errors";
import { AuthError, requireAuthenticatedUser } from "@/lib/supabase/auth";
import { QuotaError, readUserCredits } from "@/lib/supabase/quota";
import type { CreditsSnapshot } from "@/lib/credits/model";
import { readWatchaAccess, readWatchaConfig } from "@/lib/credits/watcha";

export const maxDuration = 10;

const fail = (status: number, code: AiErrorCode, error: string, headers?: Headers): Response =>
  Response.json({ code, error }, { status, headers });

export async function GET(request: Request): Promise<Response> {
  let auth;
  try {
    auth = await requireAuthenticatedUser(request);
    auth.responseHeaders.set("Cache-Control", "private, no-store");
    const local = await readUserCredits(auth.userId);
    const config = readWatchaConfig();
    let credits: CreditsSnapshot = local;
    if (config.status !== "disabled") {
      const paid = config.status === "ready" ? await readWatchaAccess(config, auth.userId).catch(() => null) : null;
      credits = paid ? {
        gamesRemaining: local.gamesRemaining + paid.remaining,
        watcha: { status: "available", purchaseAvailable: paid.purchase !== null },
      } : { ...local, watcha: { status: "unavailable" } };
    }
    return Response.json(credits, { headers: auth.responseHeaders });
  } catch (error) {
    if (error instanceof AuthError) {
      return fail(401, "AUTH_REQUIRED", "请先登录后再查看额度");
    }
    if (error instanceof QuotaError) {
      return fail(503, error.code, error.message, auth?.responseHeaders);
    }
    console.error("[api/credits] 读取额度失败：", error);
    return fail(503, "CONFIG_MISSING", "无法读取账号额度", auth?.responseHeaders);
  }
}
