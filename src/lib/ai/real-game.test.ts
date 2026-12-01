/**
 * 使用真实模型跑完整对局。通过 LLM_REAL_GAME=1 显式启用，配置方法见 CONTRIBUTING.md。
 * 用 LLM_REAL_GAME_LOCALE 选择语言，分别查看记录中的兜底率（目标低于 5%）和明确自曝。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createConfig } from "../game/config";
import { createRng } from "../game/rng";
import { createGame } from "../game/setup";
import { createAiClient, readMaxRetries, readProviderConfig } from "./client";
import { runGame, type DecisionRecord } from "./orchestrator";
import { renderTranscript } from "./transcript";
import { assignPersonas } from "../persona-catalog";
import { loadEnvLocal } from "./env-local";

/**
 * 【只返回不抛】在模块顶层抛会把整个文件炸掉，连"跳过"都做不到——
 * 于是一台配了 key 的机器上 pnpm test 直接变红，而这个测试本该与日常测试无关（踩过）。
 * 真正要报的时机是测试确实要跑的那一刻，见下面 it() 的第一行。
 */
const shadowed = loadEnvLocal();

/**
 * 跳过条件要与 readProviderConfig 的要求**逐项对齐**。
 * 只查 key 是不够的：环境里单独存着一个 LLM_API_KEY 是常见情况，
 * 那样这个测试会在没配全的机器上莫名其妙地失败，而不是老老实实跳过。
 *
 * LLM_REAL_GAME 是"现在就要烧一局"的显式开关，见文件顶部。
 */
const configured =
  process.env.LLM_REAL_GAME === "1" &&
  Boolean(process.env.LLM_API_KEY) &&
  Boolean(process.env.LLM_MODEL) &&
  Boolean(process.env.LLM_PROVIDER) &&
  process.env.LLM_PROVIDER !== "mock";

/**
 * 这一局用哪种语料。
 *
 * 【不跟界面语言走】这是个 Node 里的测试，根本没有界面。显式一个环境变量，
 * 才能"同一台机器上先跑中文再跑英文"，而那正是这个门槛要做的对比。
 */
const LOCALE: "zh" | "en" = process.env.LLM_REAL_GAME_LOCALE === "en" ? "en" : "zh";

const PLAYER_COUNT = 5;
const TRANSCRIPT_DIR = "transcripts";

/**
 * 【不能用 console.log】vitest 4 的默认 reporter 会把 console.log 整个吞掉，
 * 只有加 --reporter=verbose 才看得见——而这个测试存在的唯一意义就是把发言打出来给人读。
 * process.stdout.write 不经过那层拦截，任何 reporter 下都能出来（两种 reporter 都实测过）。
 */
const say = (text: string): void => void process.stdout.write(`${text}\n`);

/**
 * 按决策种类列一张耗时表。
 *
 * 【这是调 LLM_EXTRA_BODY / LLM_MAX_TOKENS 时唯一的依据】"感觉快了"不是依据；
 * 关掉思考模式该看到的是 p50 掉一个量级，而不是总时长少了几秒。
 * p90 与最慢一次要分开看：一次 120s 的超时重试会把平均值拉花，却藏在 p50 里。
 *
 * 未调用模型的那些（好人的任务票）单列一行，混进 p50 会把它算得虚低。
 */
function renderLatency(records: readonly DecisionRecord[]): string {
  const asked = records.filter((r) => !r.auto);
  const pct = (sorted: number[], p: number): number =>
    sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] ?? 0;

  const kinds = [...new Set(asked.map((r) => r.kind))].sort();
  const rows = kinds.map((kind) => {
    const ms = asked
      .filter((r) => r.kind === kind)
      .map((r) => r.latencyMs)
      .sort((a, b) => a - b);
    const s = (v: number) => `${(v / 1000).toFixed(1)}s`;
    return `  ${kind.padEnd(18)} ${String(ms.length).padStart(3)} 次` +
      `  p50 ${s(pct(ms, 0.5)).padStart(6)}  p90 ${s(pct(ms, 0.9)).padStart(6)}` +
      `  最慢 ${s(pct(ms, 1)).padStart(6)}`;
  });

  const total = asked.reduce((sum, r) => sum + r.latencyMs, 0);
  return [
    "=== 单次调用耗时 ===",
    ...rows,
    `  ${"合计".padEnd(18)} ${String(asked.length).padStart(3)} 次  ${(total / 1000).toFixed(0)}s`,
    `  未调用模型（唯一合法动作）：${records.length - asked.length} 次`,
  ].join("\n");
}

describe.skipIf(!configured)("真实模型试跑", () => {
  it(
    `${PLAYER_COUNT} 人全 AI 局能跑完，并打印全部发言供人工检查`,
    async () => {
      if (shadowed.length > 0) {
        // 只报变量名，绝不打印任何一边的值。
        // 沉默地"环境变量优先"会让你拿着一份没在文件里写过的配置去调 provider，
        // 表现是一个毫无线索的 401——这坑真踩过
        throw new Error(
          `.env.local 里的 ${shadowed.join("、")} 被同名的进程环境变量盖住了，` +
            `实际生效的是环境变量里那一份（这与 next dev 的行为一致）。\n` +
            `删掉它再跑，PowerShell：` +
            `[Environment]::SetEnvironmentVariable('${shadowed[0]}', $null, 'User')，然后重开终端。`,
        );
      }

      const startedAt = Date.now();
      const seed = Date.now() % 100000;
      const rng = createRng(seed);
      const config = readProviderConfig();
      const client = createAiClient(config);
      const records: DecisionRecord[] = [];

      // 人设来自随代码发布的静态库；真实对局只把预算花在实际决策上。
      const personas = assignPersonas({
        playerCount: PLAYER_COUNT,
        humanSeat: null,
        locale: LOCALE,
        seed,
      });

      const final = await runGame({
        state: createGame({
          config: createConfig(PLAYER_COUNT, { seed }),
          humanSeat: null,
          personas,
          rng,
        }),
        client,
        rng,
        locale: LOCALE,
        maxRetries: readMaxRetries(),
        hooks: {
          onDecision: (record) => {
            records.push(record);
            // 一局要跑好几分钟，不打点的话完全看不出是在跑还是卡死了。
            // 也顺便让"发言"在生成的当下就能读到，而不是等终局那一大坨
            const speech =
              "content" in record.result.payload
                ? `：${String(record.result.payload.content).slice(0, 60)}`
                : "";
            const flags =
              (record.result.fallback ? " [schema 兜底]" : "") +
              (record.rescued ? " [合法性兜底]" : "") +
              (record.auto ? " [未调用模型]" : "");
            // 两个时间都要：累计秒数说明整局跑到哪儿了，单次耗时才是调 LLM_EXTRA_BODY /
            // LLM_MAX_TOKENS 时唯一看得懂的反馈
            say(
              `  #${records.length} ${record.playerId} 号 ${record.kind}` +
                ` ${((Date.now() - startedAt) / 1000).toFixed(0)}s` +
                ` (本次 ${(record.latencyMs / 1000).toFixed(1)}s)${flags}${speech}`,
            );
          },
        },
      });

      const report = renderTranscript(final, records, {
        model: `${config.provider} / ${config.model}`,
        seed,
        // 自曝判定按这一局真正用的语料走。传错的话英文局会报出 0 条自曝，
        // 而那个漂亮的假数字正是这份记录最不该给出的东西
        locale: LOCALE,
      });
      say(`\n${report}`);
      say(`\n${renderLatency(records)}`);

      // 也落一份盘：几十条发言在终端里翻着读很难受，而"人工读一遍"正是这个测试的全部意义
      mkdirSync(TRANSCRIPT_DIR, { recursive: true });
      // 文件名带上语言：中英各跑一局是要**并排比**的，同名会把前一份盖掉
      const file = `${TRANSCRIPT_DIR}/real-game-${LOCALE}-${seed}.txt`;
      writeFileSync(file, report, "utf8");
      say(`\n对局记录已写入 ${file}\n`);

      expect(final.phase).toBe("GAME_OVER");
      expect(final.winner).not.toBeNull();
      expect(records.length).toBeGreaterThan(20);

      // 刻意不断言 fallback 阈值。那个数字是给人看的判断依据，
      // 写成断言只会让这个本来就依赖外部服务的测试更脆
    },
    // 一局约 60-80 次 LLM 调用。推理模型不加 LLM_EXTRA_BODY 时单次就要 10s 以上，
    // 300s 根本不够（踩过）；给足 20 分钟，反正跑不完会一路打点，看得见卡在哪
    1_200_000,
  );
});
