import { z } from "zod";
import { purchaseLinkSchema, type PurchaseLink } from "./model";

type ConfiguredWatcha = { status: "ready"; apiKey: string; entitlementId: string };
type WatchaConfig = ConfiguredWatcha | { status: "disabled" | "unavailable" };

const quota = z.object({ type: z.literal("quota"), remaining: z.number().int().nonnegative() });
const accessResponse = z.object({
  access: z.enum(["granted", "purchase_required", "unavailable"]),
  entitlement: quota,
  reason: z.unknown().optional(),
  purchase: z.unknown().optional(),
});
const consumeResponse = z.object({ consumed: z.literal(1), entitlement: quota });
const errorResponse = z.object({ error: z.object({ code: z.string() }) });

export function readWatchaConfig(): WatchaConfig {
  const apiKey = process.env.WATCHA_PAY_API_KEY?.trim();
  const entitlementId = process.env.WATCHA_PAY_ENTITLEMENT_ID?.trim();
  if (!apiKey && !entitlementId) return { status: "disabled" };
  if (!apiKey || !entitlementId?.startsWith("ent_")) return { status: "unavailable" };
  return { status: "ready", apiKey, entitlementId };
}

export class WatchaError extends Error {
  constructor(readonly retryAfter?: number) { super("WATCHA_UNAVAILABLE"); }
}

function retryAfterSeconds(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isSafeInteger(seconds) ? Math.min(Math.max(seconds, 0), 2_147_483_647) : undefined;
}

function unexpected(operation: string, response: Response, body: unknown): WatchaError {
  const traceId = response.headers.get("x-trace-id") ?? (
    body && typeof body === "object" && "trace_id" in body ? body.trace_id : null
  );
  const error = errorResponse.safeParse(body);
  console.warn("[watcha-pay] unexpected entitlement response", {
    operation, status: response.status,
    code: error.success && /^[a-z0-9_]{1,64}$/.test(error.data.error.code) ? error.data.error.code : undefined,
    traceId: typeof traceId === "string" && /^[\w-]{1,128}$/.test(traceId) ? traceId : undefined,
  });
  return new WatchaError(response.status === 429 ? retryAfterSeconds(response.headers.get("retry-after")) : undefined);
}

async function entitlementRequest(
  config: ConfiguredWatcha, userId: string, operation: "access" | "consume", idempotencyKey?: string,
) {
  try {
    const response = await fetch(`https://pay.watcha.cn/v1/entitlements/${operation}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        entitlement_id: config.entitlementId, user_id: userId,
        ...(idempotencyKey ? { amount: 1, idempotency_key: idempotencyKey } : {}),
      }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    const body: unknown = await response.json().catch(() => null);
    return { response, body };
  } catch {
    console.warn("[watcha-pay] entitlement request failed", operation);
    throw new WatchaError();
  }
}

export async function readWatchaAccess(config: ConfiguredWatcha, userId: string): Promise<{
  remaining: number; purchase: PurchaseLink | null;
}> {
  const { response, body } = await entitlementRequest(config, userId, "access");
  const result = accessResponse.safeParse(body);
  if (response.status !== 200 || !result.success) throw unexpected("access", response, body);
  const { access, entitlement, reason, purchase } = result.data;
  if (access === "unavailable") {
    if (!z.object({ code: z.literal("purchasing_suspended") }).safeParse(reason).success) throw unexpected("access", response, body);
    return { remaining: entitlement.remaining, purchase: null };
  }
  const link = z.object({ url: z.unknown(), qr_code_url: z.unknown().optional() }).safeParse(purchase);
  const checked = link.success ? purchaseLinkSchema.safeParse({ url: link.data.url, qrCodeUrl: link.data.qr_code_url }) : null;
  return { remaining: entitlement.remaining, purchase: checked?.success ? checked.data : null };
}

export async function consumeWatchaCredit(config: ConfiguredWatcha, userId: string, idempotencyKey: string): Promise<"consumed" | "insufficient"> {
  const { response, body } = await entitlementRequest(config, userId, "consume", idempotencyKey);
  if (response.status === 200 && consumeResponse.safeParse(body).success) return "consumed";
  const error = errorResponse.safeParse(body);
  if (response.status === 409 && error.success && error.data.error.code === "insufficient_quota") return "insufficient";
  throw unexpected("consume", response, body);
}
