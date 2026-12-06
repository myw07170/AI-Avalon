import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveGamePersistence } from "./client";
import { MemoryStorage, savedGame } from "./test-helpers";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
beforeEach(() => vi.stubGlobal("navigator", {}));
describe("local saves and writer ownership", () => {
  it("clears ten-player backups for every owner and preserves a resumable nine-player game", async () => {
    vi.useFakeTimers();
    const storage = new MemoryStorage();
    const backup = (count: number) => {
      const snapshot = savedGame(42, 0, count);
      return { snapshot, handle: { gameId: snapshot.gameId, writerId: crypto.randomUUID(), epoch: 1, revision: 0 } };
    };
    const local = new ActiveGamePersistence(null, storage);
    const other = new ActiveGamePersistence("old-account", storage);
    const nine = new ActiveGamePersistence("active-account", storage);
    const nineBackup = JSON.stringify(backup(9));
    const ten = backup(10);
    storage.setItem(local.key, JSON.stringify(ten));
    storage.setItem(other.key, JSON.stringify(backup(10)));
    storage.setItem(nine.key, nineBackup);
    storage.setItem("avalon.locale", "zh");

    expect(await local.summary()).toBeNull();
    expect(storage.getItem(other.key)).toBeNull();
    expect(storage.getItem(nine.key)).toBe(nineBackup);
    expect(storage.getItem("avalon.locale")).toBe("zh");
    await expect(local.resume(ten.snapshot.gameId, false)).rejects.toMatchObject({ code: "GAME_GONE" });
    const snapshot = savedGame(23, 0, 9);
    await local.start(snapshot);
    await local.release();
    expect((await local.resume(snapshot.gameId, false)).snapshot).toEqual(snapshot);
    local.stop();
  });
  it("refreshes, takes over and rejects the stale tab's writes", async () => {
    vi.useFakeTimers();
    const storage = new MemoryStorage();
    const first = new ActiveGamePersistence(null, storage);
    const snapshot = savedGame();
    await first.start(snapshot);
    const second = new ActiveGamePersistence(null, storage);
    expect((await second.summary())?.occupied).toBe(true);
    await expect(second.resume(snapshot.gameId, false)).rejects.toMatchObject({ code: "GAME_OCCUPIED" });
    await second.resume(snapshot.gameId, true);
    await expect(first.save({ ...snapshot, paused: true })).rejects.toMatchObject({ code: "GAME_CONFLICT" });
    expect(second.envelope!.snapshot.paused).toBe(false);
    await second.release();
    const third = new ActiveGamePersistence(null, storage);
    await third.resume(snapshot.gameId, false);
    expect(third.envelope!.snapshot).toEqual(snapshot);
    third.stop(); first.stop();
  });
  it("blocks a second start and cannot resurrect an abandoned game", async () => {
    vi.useFakeTimers();
    const storage = new MemoryStorage();
    const first = new ActiveGamePersistence(null, storage);
    const snapshot = savedGame();
    await first.start(snapshot);
    const second = new ActiveGamePersistence(null, storage);
    await expect(second.start(savedGame())).rejects.toMatchObject({ code: "GAME_EXISTS" });
    await second.abandon(snapshot.gameId);
    await expect(first.save(snapshot)).rejects.toMatchObject({ code: "GAME_CONFLICT" });
    expect(await second.summary()).toBeNull();
    first.stop();
  });
  it("preserves a terminal snapshot until completion succeeds", async () => {
    vi.useFakeTimers();
    const storage = new MemoryStorage();
    const client = new ActiveGamePersistence("user-1", storage);
    const snapshot = savedGame();
    const handle = { gameId: snapshot.gameId, writerId: client.writerId, epoch: 1, revision: 0 };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ snapshot, handle })).mockRejectedValueOnce(new Error("offline")));
    await client.start(snapshot);
    await expect(client.save({ ...snapshot, paused: true })).rejects.toMatchObject({ code: "SAVE_UNAVAILABLE" });
    const backup = JSON.parse(storage.getItem(client.key)!);
    expect(backup.snapshot.paused).toBe(true);
    expect(backup.handle.revision).toBe(1);
    await expect(client.flush()).rejects.toMatchObject({ code: "SAVE_UNAVAILABLE" });
    client.stop();
  });
  it("requests minimal cloud writes and accepts both server response formats", async () => {
    vi.useFakeTimers();
    const client = new ActiveGamePersistence("user-1", new MemoryStorage());
    const snapshot = savedGame();
    const handle = { gameId: snapshot.gameId, writerId: client.writerId, epoch: 1, revision: 0 };
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ snapshot, handle }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(Response.json({ snapshot, handle: { ...handle, revision: 1 } }));
    vi.stubGlobal("fetch", fetchMock);
    await client.start(snapshot);
    await client.save(snapshot);
    await client.heartbeat();
    const preferences = fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get("Prefer"));
    expect(preferences).toEqual([null, "return=minimal", "return=minimal"]);
    client.stop();
  });
  it("storage denial fails local play instead of claiming it was saved", async () => {
    const storage = new MemoryStorage();
    vi.spyOn(storage, "setItem").mockImplementation(() => { throw new Error("denied"); });
    const client = new ActiveGamePersistence(null, storage);
    await expect(client.start(savedGame())).rejects.toMatchObject({ code: "LOCAL_UNAVAILABLE" });
    client.stop();
  });
  it("reacquires an expired lease when retrying completion without forcing takeover", async () => {
    vi.useFakeTimers();
    const storage = new MemoryStorage();
    const client = new ActiveGamePersistence("user-1", storage);
    const snapshot = savedGame();
    snapshot.checkpoint.state.phase = "GAME_OVER";
    snapshot.checkpoint.state.winner = "EVIL";
    snapshot.checkpoint.state.winReason = "REJECT_LIMIT";
    const handle = { gameId: snapshot.gameId, writerId: client.writerId, epoch: 1, revision: 0 };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ snapshot, handle }))
      .mockResolvedValueOnce(Response.json({ code: "GAME_CONFLICT" }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ snapshot, handle: { ...handle, epoch: 2 } }))
      .mockResolvedValueOnce(Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    await client.start(snapshot);
    await client.finish();
    expect(JSON.parse(fetchMock.mock.calls[2]![1].body).takeover).toBe(false);
    expect(storage.getItem(client.key)).toBeNull();
    expect(client.envelope).toBeNull();
  });
});
