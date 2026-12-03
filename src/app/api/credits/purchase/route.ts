import { readWatchaAccess, readWatchaConfig, WatchaError } from "@/lib/credits/watcha";
import { AuthError, requireAuthenticatedUser } from "@/lib/supabase/auth";

export const maxDuration = 10;

export async function POST(request: Request): Promise<Response> {
  let headers = new Headers({ "Cache-Control": "private, no-store" });
  try {
    const auth = await requireAuthenticatedUser(request);
    headers = auth.responseHeaders;
    headers.set("Cache-Control", "private, no-store");
    const config = readWatchaConfig();
    if (config.status === "unavailable") throw new WatchaError();
    const access = config.status === "ready" ? await readWatchaAccess(config, auth.userId) : null;
    if (!access?.purchase) return Response.json({ code: "PURCHASE_UNAVAILABLE" }, { status: 409, headers });
    return Response.json(access.purchase, { headers });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ code: "AUTH_REQUIRED" }, { status: 401, headers });
    if (error instanceof WatchaError && error.retryAfter !== undefined) headers.set("Retry-After", String(error.retryAfter));
    return Response.json({ code: "WATCHA_UNAVAILABLE" }, { status: 503, headers });
  }
}
