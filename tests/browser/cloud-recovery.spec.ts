import { test, expect, type Page } from "@playwright/test";
import { reviewFixture } from "./review-fixture";
import { PGlite } from "@electric-sql/pglite";
import { createServer, type Server } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

test.use({ locale: "zh-CN" });

// Isolated Auth/PostgREST test double backed by real Postgres. The browser and
// Next.js routes are unmodified; no real account, provider or deployment is used.
let db: PGlite;
let server: Server;
const userId = "e7c4a23f-07f6-4f5c-a187-2c3321fc7f62";
const testUser = { id: userId, aud: "authenticated", role: "authenticated", email: "recovery@example.test", email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], created_at: new Date().toISOString() };
const token = (expiresIn = 3600) => `${Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")}.${Buffer.from(JSON.stringify({ sub: userId, aud: "authenticated", role: "authenticated", email: testUser.email, exp: Math.floor(Date.now() / 1000) + expiresIn, iat: Math.floor(Date.now() / 1000) })).toString("base64url")}.dGVzdA`;

test.beforeAll(async () => {
  db = await PGlite.create();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as 'select null::uuid';
    grant usage on schema public, auth to service_role, authenticated, anon;
    grant all on auth.users to service_role;
    alter default privileges in schema public grant all on tables to service_role;`);
  const migrations = join(process.cwd(), "supabase", "migrations");
  for (const file of readdirSync(migrations).filter(f => f.endsWith(".sql")).sort()) await db.exec(readFileSync(join(migrations, file), "utf8"));
  await db.query("insert into auth.users(id) values ($1)", [userId]);
  server = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "authorization,apikey,content-type,x-client-info,x-supabase-api-version");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Content-Type", "application/json");
    if (req.method === "OPTIONS") { res.end("{}"); return; }
    const url = new URL(req.url!, "http://127.0.0.1:54329");
    const reply = (value: unknown, status = 200) => { res.statusCode = status; res.end(JSON.stringify(value)); };
    try {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      if (url.pathname === "/auth/v1/token") { reply({ access_token: token(), refresh_token: "test-refresh-token", token_type: "bearer", expires_in: 3600, user: testUser }); return; }
      if (url.pathname === "/auth/v1/user") { reply(testUser); return; }
      if (url.pathname === "/auth/v1/logout") { reply({}); return; }
      if (url.pathname === "/rest/v1/rpc/active_game_command") {
        const value = await db.transaction(async tx => {
          await tx.exec("set local role service_role");
          const result = await tx.query<{ result: unknown }>("select public.active_game_command($1,$2,$3) as result", [body.p_user_id, body.p_operation, JSON.stringify(body.p_payload)]);
          return result.rows[0]!.result;
        });
        reply(value); return;
      }
      if (url.pathname === "/rest/v1/user_credits") {
        if (req.method === "POST") { reply({ code: "23505", message: "duplicate" }, 409); return; }
        const result = await db.query("select games_remaining from public.user_credits where user_id=$1", [userId]);
        reply(result.rows[0]); return;
      }
      if (url.pathname === "/rest/v1/game_sessions") { reply([]); return; }
      reply({ message: `Unhandled test endpoint: ${url.pathname}` }, 404);
    } catch (error) { reply({ code: "P0001", message: (error as Error).message }, 400); }
  });
  await new Promise<void>(resolve => server.listen(54329, "127.0.0.1", resolve));
});
test.afterAll(async () => {
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  await db?.close();
});

async function signIn(page: Page) {
  await page.goto("/");
  await page.locator('input[type="email"]').fill(testUser.email);
  await page.locator('input[type="password"]').fill("test-password");
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole("button", { name: "入座", exact: true })).toBeVisible();
}

test("a page refreshes an expiring auth cookie before the next API request", async ({ context, baseURL }) => {
  const session = {
    access_token: token(10), refresh_token: "test-refresh-token", token_type: "bearer",
    expires_at: Math.floor(Date.now() / 1000) + 10, expires_in: 10, user: testUser,
  };
  const name = "sb-127-auth-token";
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  await context.addCookies([{ name, value, url: baseURL! }]);
  const artwork = await context.request.get("/art/round-table.png");
  expect(artwork.status()).toBe(200);
  expect(artwork.headers()["set-cookie"]).toBeUndefined();
  // Direct HTTP requests isolate the Proxy from client-side session refresh.
  const page = await context.request.get("/");
  expect(page.status()).toBe(200);
  expect(page.headers()["set-cookie"]).toContain(name);
  const updated = (await context.cookies()).find(cookie => cookie.name === name);
  expect(updated?.value).toBeTruthy();
  expect(updated?.value).not.toBe(value);
  const credits = await context.request.get("/api/credits");
  expect(credits.status()).toBe(200);
  expect(credits.headers()["set-cookie"]).toBeUndefined();
});

async function expectAccountCredits(page: Page, remaining: number) {
  const response = await page.request.get("/api/credits");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ gamesRemaining: remaining });
  await page.getByRole("button", { name: "账户信息", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "账户信息", exact: true });
  await expect(dialog.getByText(`剩余额度：${remaining} 局`, { exact: true })).toBeVisible();
  await expect(dialog.getByText(/免费|购买/)).toHaveCount(0);
  await expect(dialog.getByLabel("API Key", { exact: true })).toHaveCount(0);
  await expect(dialog.getByText("自带 LLM", { exact: true })).toHaveCount(0);
  await expect(dialog.getByText(testUser.email, { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "修改密码", exact: true })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "登出", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "关闭账户信息", exact: true }).click();
}

test("two browsers recover the same platform session, take over, and keep the original quota", async ({ browser }) => {
  const firstContext = await browser.newContext({ locale: "zh-CN" });
  const secondContext = await browser.newContext({ locale: "zh-CN" });
  const first = await firstContext.newPage();
  const second = await secondContext.newPage();
  try {
    await signIn(first);
    await expectAccountCredits(first, 2);
    await first.getByRole("button", { name: "入座", exact: true }).click();
    await expect(first.getByRole("button", { name: "保存并退出", exact: true })).toBeVisible();
    const stored = await db.query<{ game_session_id: string; snapshot: { gameId: string } }>("select game_session_id,snapshot from public.active_games where user_id=$1", [userId]);
    const sessionId = stored.rows[0]!.game_session_id;
    expect(sessionId).toBeTruthy();
    await signIn(second);
    await expect(second.getByRole("heading", { name: "未结束的对局" })).toBeVisible();
    second.on("dialog", dialog => dialog.accept());
    await second.getByRole("button", { name: "接管对局", exact: true }).click();
    await expect(second.getByRole("button", { name: "保存并退出", exact: true })).toBeVisible();
    await first.getByRole("button", { name: "保存并退出", exact: true }).click();
    await expect(first.getByText("当前页面已失去对局控制权，请从首页重新继续。", { exact: true })).toBeVisible();
    await second.reload();
    await second.getByRole("button", { name: /继续对局|接管对局/ }).click();
    await expect(second.getByRole("button", { name: "保存并退出", exact: true })).toBeVisible();
    await second.getByRole("button", { name: "翻开查看身份", exact: true }).click();
    await second.getByRole("button", { name: "记住了，开始", exact: true }).click();
    await expect.poll(async () => {
      const state = await db.query<{ phase: string }>("select snapshot->'checkpoint'->'state'->>'phase' as phase from public.active_games where user_id=$1", [userId]);
      return state.rows[0]?.phase;
    }).not.toBe("SETUP");
    await second.getByRole("button", { name: "保存并退出", exact: true }).click();
    await expect(second.getByRole("heading", { name: "未结束的对局" })).toBeVisible();
    const row = await db.query<{ game_session_id: string }>("select game_session_id from public.active_games where user_id=$1", [userId]);
    expect(row.rows[0]!.game_session_id).toBe(sessionId);
    const credits = await db.query<{ remaining: number }>("select games_remaining as remaining from public.user_credits where user_id=$1", [userId]);
    expect(credits.rows[0]!.remaining).toBe(1);
    await expectAccountCredits(second, 1);
    const sessions = await db.query<{ count: number }>("select count(*)::int as count from public.game_sessions where user_id=$1", [userId]);
    expect(sessions.rows[0]!.count).toBe(1);
  } finally { await firstContext.close(); await secondContext.close(); }
});

test("history opens a saved review and supports retry and deletion across viewports", async ({ page }) => {
  const snapshot = await reviewFixture("zh");
  const review = { ...snapshot.summary, id: "d6d8a139-bae0-4920-b82f-ebf0157e85d2", endedAt: "2026-02-01T12:00:00Z" };
  const reviews = [review, ...Array.from({ length: 4 }, (_, i) => ({
    ...review, id: "older-" + i, endedAt: new Date(Date.UTC(2026, 0, 31 - i, 12)).toISOString(),
    humanSeat: i % 2 ? null : i, winner: i % 2 ? "GOOD" : "EVIL", goodScore: i % 2 ? 3 : 1, evilScore: i % 2 ? 1 : 3,
  }))];
  let reads = 0;
  let deleted = false;
  let offline = false;
  await page.route("**/api/active-game", route => route.fulfill({ json: { summary: null } }));
  await page.route("**/api/game-sessions", route => {
    reads++;
    if (offline) return route.fulfill({ status: 503, json: {} });
    return route.fulfill({ json: { reviews: deleted ? reviews.slice(1) : reviews } });
  });
  await page.route("**/api/game-sessions/" + review.id + "/review", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { review: snapshot } });
    expect(route.request().method()).toBe("DELETE");
    deleted = true;
    return route.fulfill({ json: { id: review.id } });
  });
  await page.setViewportSize({ width: 1280, height: 850 });
  await signIn(page);
  expect(reads).toBe(0);
  await page.getByRole("link", { name: "历史复盘", exact: true }).click();
  const cards = page.getByRole("main").getByRole("listitem");
  await expect(cards).toHaveCount(5);
  await expect(page.getByRole("button", { name: "账户信息" })).toBeVisible();
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  for (const [width, columns] of [[1280, 3], [768, 2], [390, 1]] as const) {
    await page.setViewportSize({ width, height: 850 });
    const tops = await cards.evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
    expect(tops.filter(top => top === tops[0])).toHaveLength(columns);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: "test-results/ui/history-" + width + ".png", fullPage: true });
  }
  const entry = page.locator('a[href="/reviews/' + review.id + '"]');
  await entry.click();
  await expect(page.getByRole("tablist")).toBeVisible();
  await page.getByRole("link", { name: "返回历史复盘" }).click();
  await expect(entry).toBeVisible();
  await cards.first().getByRole("button", { name: /^删除复盘/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "取消", exact: true }).click();
  await expect(entry).toBeVisible();
  await cards.first().getByRole("button", { name: /^删除复盘/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "删除", exact: true }).click();
  await expect(entry).toHaveCount(0);
  await expect(cards).toHaveCount(4);
  offline = true;
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  offline = false;
  await page.getByRole("button", { name: "重试", exact: true }).click();
  await expect(cards).toHaveCount(4);
  await expect(entry).toHaveCount(0);
  await page.getByRole("button", { name: "Switch to English" }).click();
  await expect(page.getByRole("heading", { name: "Past games" })).toBeVisible();
  await expect(cards.first()).toContainText("Evil wins");
  await expect(cards.first()).toContainText("Seat 1");
  reviews.splice(1);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("Finished remote games will be saved here automatically.")).toBeVisible();
  await expect(cards).toHaveCount(0);
});

test("offers checkout from account credits and a rejected start, then refreshes on return", async ({ browser }) => {
  const context = await browser.newContext({ locale: "zh-CN" });
  const page = await context.newPage();
  let remaining = 0;
  let purchases = 0;
  const checkoutUrl = "https://pay.example.test/checkout";
  await page.route("**/api/credits", route => route.fulfill({ json: {
    gamesRemaining: remaining, watcha: { status: "available", purchaseAvailable: true },
  } }));
  await page.route("**/api/credits/purchase", route => {
    expect(route.request().method()).toBe("POST");
    purchases += 1;
    return route.fulfill({ json: { url: checkoutUrl } });
  });
  await page.route("**/api/game-sessions", route => route.request().method() === "POST"
    ? route.fulfill({ status: 402, json: { code: "NO_GAME_CREDITS" } }) : route.fallback());
  await page.route("**/api/active-game", route => route.fulfill({ json: { summary: null } }));

  try {
    await signIn(page);
    await page.getByRole("button", { name: "账户信息", exact: true }).click();
    const account = page.getByRole("dialog", { name: "账户信息", exact: true });
    await expect(account.getByText("剩余额度：0 局", { exact: true })).toBeVisible();
    expect(purchases).toBe(0);
    await account.getByRole("button", { name: "购买对局额度", exact: true }).click();
    const purchase = page.getByRole("dialog", { name: "购买对局额度", exact: true });
    await expect(purchase.getByRole("link", { name: "前往爱猹收购买" })).toHaveAttribute("href", checkoutUrl);

    remaining = 5;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(purchase.getByText("剩余额度：5 局", { exact: true })).toBeVisible();
    await purchase.getByRole("button", { name: "关闭额度购买" }).click();
    await expect(account.getByRole("button", { name: "购买对局额度", exact: true })).toBeVisible();
    await account.getByRole("button", { name: "关闭账户信息" }).click();

    remaining = 0;
    await page.getByRole("button", { name: "入座", exact: true }).click();
    await page.getByRole("alert").getByRole("button", { name: "购买对局额度", exact: true }).click();
    await expect(purchase.getByRole("link", { name: "前往爱猹收购买" })).toBeVisible();
    expect(purchases).toBe(2);
  } finally { await context.close(); }
});
