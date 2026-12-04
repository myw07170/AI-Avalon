import { ZodError } from "zod";
import { AuthError, requireAuthenticatedUser } from "./auth";
import { ActiveGameError } from "./active-games";
import { InvalidActiveGameSnapshot } from "@/lib/active-game/snapshot";

export async function activeRoute(
  request: Request,
  action: (userId: string) => Promise<unknown>,
  options?: { allowMinimal: boolean },
): Promise<Response> {
  let headers: Headers | undefined;
  try {
    const auth = await requireAuthenticatedUser(request);
    headers = auth.responseHeaders;
    headers.set("Cache-Control", "private, no-store");
    const result = await action(auth.userId);
    if (options?.allowMinimal && request.headers.get("Prefer")?.split(",").some(value => value.trim().toLowerCase() === "return=minimal")) {
      headers.set("Preference-Applied", "return=minimal");
      return new Response(null, { status: 204, headers });
    }
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof ActiveGameError && error.retryAfter !== undefined) headers?.set("Retry-After", String(error.retryAfter));
    const code = error instanceof AuthError ? "AUTH_REQUIRED" : error instanceof ActiveGameError ? error.code : error instanceof ZodError || error instanceof SyntaxError || error instanceof InvalidActiveGameSnapshot ? "INVALID_SAVE" : "SAVE_UNAVAILABLE";
    const status = error instanceof AuthError ? 401 : error instanceof ActiveGameError ? error.status : code === "INVALID_SAVE" ? 400 : 503;
    return Response.json({ code }, { status, headers });
  }
}
