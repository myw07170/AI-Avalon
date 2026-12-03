import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { POST } from "./purchase/route";

const routeMocks = vi.hoisted(() => {
  class MockAuthError extends Error {}
  class MockQuotaError extends Error {
    constructor(
      readonly code: "QUOTA_EXHAUSTED" | "GAME_SESSION_REQUIRED" | "AI_CALL_LIMIT" | "CONFIG_MISSING",
      message: string,
    ) {
      super(message);
    }
  }

  return {
    AuthError: MockAuthError,
    QuotaError: MockQuotaError,
    requireAuthenticatedUser: vi.fn(),
    readUserCredits: vi.fn(),
  };
});

vi.mock("@/lib/supabase/auth", () => ({
  AuthError: routeMocks.AuthError,
  requireAuthenticatedUser: routeMocks.requireAuthenticatedUser,
}));

vi.mock("@/lib/supabase/quota", () => ({
  QuotaError: routeMocks.QuotaError,
  readUserCredits: routeMocks.readUserCredits,
}));

const get = (): Promise<Response> => GET(new Request("http://localhost/api/credits"));
const purchase = () => POST(new Request("http://localhost/api/credits/purchase", {
  method: "POST", body: JSON.stringify({ user_id: "ignored-user" }),
}));
const checkout = { url: "alipays://platformapi/startapp?appId=20000067", qr_code_url: "https://example.test/short-lived-qr" };

beforeEach(() => {
  vi.stubEnv("WATCHA_PAY_API_KEY", "");
  vi.stubEnv("WATCHA_PAY_ENTITLEMENT_ID", "");
});

afterEach(() => {
  routeMocks.requireAuthenticatedUser.mockReset();
  routeMocks.readUserCredits.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("爱猹收购买入口", () => {
  beforeEach(() => {
    vi.stubEnv("WATCHA_PAY_API_KEY", "test-key");
    vi.stubEnv("WATCHA_PAY_ENTITLEMENT_ID", "ent_test");
    routeMocks.requireAuthenticatedUser.mockResolvedValue({ userId: "signed-in-user", responseHeaders: new Headers() });
    routeMocks.readUserCredits.mockResolvedValue({ gamesRemaining: 2 });
  });

  it("汇总余额并按需返回同一登录用户的托管入口", async () => {
    const fetchMock = vi.fn(async () => Response.json({
      access: "granted", entitlement: { type: "quota", remaining: 5 }, purchase: checkout,
    }));
    vi.stubGlobal("fetch", fetchMock);
    const credits = await get();
    expect(credits.headers.get("cache-control")).toBe("private, no-store");
    expect(await credits.json()).toEqual({ gamesRemaining: 7, watcha: { status: "available", purchaseAvailable: true } });
    const response = await purchase();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ url: checkout.url, qrCodeUrl: checkout.qr_code_url });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenLastCalledWith("https://pay.watcha.cn/v1/entitlements/access", expect.objectContaining({
      method: "POST", headers: expect.objectContaining({ Authorization: "Bearer test-key" }),
      body: JSON.stringify({ entitlement_id: "ent_test", user_id: "signed-in-user" }),
    }));
  });

  it("保留下架商品余额，并隐藏购买链接", async () => {
    const fetchMock = vi.fn(async () => Response.json({
      access: "unavailable", reason: { code: "purchasing_suspended" }, entitlement: { type: "quota", remaining: 3 }, purchase: checkout,
    }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await (await get()).json()).toEqual({ gamesRemaining: 5, watcha: { status: "available", purchaseAvailable: false } });
    expect((await purchase()).status).toBe(409);
  });

  it("平台返回未知状态时保留站内余额", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ access: "unknown", entitlement: { type: "quota", remaining: 9 } })));
    expect(await (await get()).json()).toEqual({ gamesRemaining: 2, watcha: { status: "unavailable" } });
    expect((await purchase()).status).toBe(503);
  });

  it("已登录且链接协议受支持时才返回购买入口", async () => {
    const fetchMock = vi.fn(async () => Response.json({
      access: "purchase_required", entitlement: { type: "quota", remaining: 0 }, purchase: { url: "javascript:alert(1)" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    routeMocks.requireAuthenticatedUser.mockRejectedValueOnce(new routeMocks.AuthError());
    expect((await purchase()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await purchase()).status).toBe(409);
  });

  it("保留上游限流的等待时间，即使错误正文为空", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 429, headers: { "Retry-After": "30" } })));
    const response = await purchase();
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("30");
  });
});

describe("/api/credits", () => {
  it("未登录时 401", async () => {
    routeMocks.requireAuthenticatedUser.mockRejectedValue(new routeMocks.AuthError("no session"));

    const response = await get();

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ code: "AUTH_REQUIRED" });
    expect(routeMocks.readUserCredits).not.toHaveBeenCalled();
  });

  it("登录后只读取当前用户额度", async () => {
    routeMocks.requireAuthenticatedUser.mockResolvedValue({
      userId: "user-1",
      email: "user@example.com",
      responseHeaders: new Headers(),
    });
    routeMocks.readUserCredits.mockResolvedValue({
      gamesRemaining: 3,
    });

    const response = await get();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      gamesRemaining: 3,
    });
    expect(routeMocks.readUserCredits).toHaveBeenCalledWith("user-1");
  });

  it("额度读取失败时返回 503", async () => {
    routeMocks.requireAuthenticatedUser.mockResolvedValue({
      userId: "user-1",
      email: "user@example.com",
      responseHeaders: new Headers(),
    });
    routeMocks.readUserCredits.mockRejectedValue(
      new routeMocks.QuotaError("CONFIG_MISSING", "database unavailable"),
    );

    const response = await get();

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      code: "CONFIG_MISSING",
      error: "database unavailable",
    });
  });
});
