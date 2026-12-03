import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const COMPONENTS_DIR = new URL("./", import.meta.url);
const STORE = new URL("../store/game.ts", import.meta.url);

/** 忽略注释中对私有状态的说明。 */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

function sourceFiles(): Array<{ name: string; text: string }> {
  return readdirSync(COMPONENTS_DIR, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name))
    .map((name) => name.replaceAll("\\", "/"))
    .map((name) => ({
      name,
      text: stripComments(readFileSync(new URL(name, COMPONENTS_DIR), "utf8")),
    }));
}

describe("组件够不着全知状态", () => {
  const files = sourceFiles();

  it("扫描根目录和功能子目录", () => {
    expect(files.length).toBeGreaterThan(10);
    expect(files.some(({ name }) => !name.includes("/"))).toBe(true);
    expect(files.some(({ name }) => name.includes("/"))).toBe(true);
  });

  it("没有任何组件 import gameStateAtom", () => {
    const offenders = files
      .filter((file) => file.text.includes("gameStateAtom"))
      .map((file) => file.name);

    expect(offenders).toEqual([]);
  });

  it("没有任何组件认识 GameState 这个类型", () => {
    const offenders = files
      .filter((file) => /\bGameState\b/.test(file.text))
      .map((file) => file.name);

    expect(offenders).toEqual([]);
  });
});

describe("store 的私有 atom 没有被导出", () => {
  const text = readFileSync(STORE, "utf8");

  // 私有 atom 持有未公开的心证和推进对局的句柄。
  it.each([
    "decisionsAtom",
    "pendingTurnAtom",
    "abortAtom",
    "pauseStateAtom",
    "gateAtom",
  ])("%s 是私有的", (name) => {
    expect(text).toContain(`const ${name} = atom`);
    expect(text).not.toContain(`export const ${name}`);
  });

  it("能拿到 AI 心证的公开入口只有两个，而且各自带闸", () => {
    expect(text).toContain("export const reviewDecisionsAtom");
    expect(text).toMatch(/reveal == null\) return EMPTY_DECISIONS/);

    expect(text).toContain("export const liveDecisionsAtom");
    expect(text).toMatch(/mySeatAtom\) !== null\) return EMPTY_DECISIONS/);
  });

  it("没有第三个地方直接读 decisionsAtom", () => {
    // 七处使用包括声明、两个公开投影、写入、清理以及私有存档的读写。
    const stripped = stripComments(text);
    expect(stripped.split("decisionsAtom").length - 1).toBe(7);
    expect(stripped).not.toContain("export function snapshotOf");
    expect(stripped).not.toContain("export const checkpointAtom");
    expect(stripped).not.toContain("export const persistenceAtom");
  });
});
