/** 队长的选人说明与同次提议的讨论共用一个发言分组。 */
import type { Messages } from "@/i18n/messages";
import type { AnyView, PlayerId, Speech } from "@/lib/game";
import { describeVotes, type VoteTally } from "./vote-model";

export type SpeechKind = "proposal" | "speech";

export interface FeedEntry {
  seq: number;
  playerId: PlayerId;
  name: string;
  isSelf: boolean;
  content: string;
  /** 引擎只校验发言动作的时机，显示层负责识别空内容。 */
  isSilent: boolean;
  kind: SpeechKind;
  /** 只有该组第一条有，用来画分隔线 */
  groupLabel: string | null;
}

interface Group {
  key: string;
  label: string;
}

/** 用任务轮次和提议序号归组，区分同轮多次组队讨论。 */
function groupOf(speech: Speech, msg: Messages): Group {
  const round = speech.missionIndex + 1;
  return {
    key: `propose-${speech.missionIndex}-${speech.attempt}`,
    label: msg.feed.groupProposal(round, speech.attempt + 1),
  };
}

function kindOf(phase: Speech["phase"]): SpeechKind {
  if (phase === "TEAM_BUILDING") return "proposal";
  return "speech";
}

export function describeFeed(view: AnyView, msg: Messages): FeedEntry[] {
  const nameOf = new Map(view.players.map((p) => [p.id, p.name]));
  let lastGroup: string | null = null;

  // speeches 只被追加，seq 就是下标顺序，不需要再排一次
  return view.speeches.map((speech) => {
    const group = groupOf(speech, msg);
    const isNewGroup = group.key !== lastGroup;
    lastGroup = group.key;

    return {
      seq: speech.seq,
      playerId: speech.playerId,
      name: nameOf.get(speech.playerId) ?? msg.seat.short(speech.playerId),
      isSelf: speech.playerId === view.selfId,
      content: speech.content,
      isSilent: speech.content.trim().length === 0,
      kind: kindOf(speech.phase),
      groupLabel: isNewGroup ? group.label : null,
    };
  });
}

// ---------------------------------------------------------------------------
// 时间轴：发言 + 组队投票结果
// ---------------------------------------------------------------------------

/**
 * 时间轴在发言之外插入每次组队投票结果。
 */
export type TimelineItem =
  | {
      type: "speech";
      key: string;
      groupLabel: string | null;
      /** 轮次用于在终局将发言和投票切成对应的复盘段落。 */
      missionIndex: number;
      entry: FeedEntry;
    }
  | {
      type: "vote";
      key: string;
      groupLabel: string | null;
      missionIndex: number;
      tally: VoteTally;
    };

/** 每次投票的摘要放在同组最后一条发言后。 */
export function describeTimeline(view: AnyView, msg: Messages): TimelineItem[] {
  const entries = describeFeed(view, msg);
  const unflushed = new Map(describeVotes(view, msg).map((tally) => [tally.key, tally]));
  const items: TimelineItem[] = [];
  let currentKey: string | null = null;
  // 兜底用：speeches 与 entries 一一对应，取不到的那一格沿用上一条的轮次，
  // 而不是给 0——那会把一条发言悄悄挪到第一轮去
  let currentMissionIndex = 0;

  const flush = (key: string | null): void => {
    if (key === null) return;
    const tally = unflushed.get(key);
    if (!tally) return;
    unflushed.delete(key);
    items.push({
      type: "vote",
      key: `vote-${tally.key}`,
      groupLabel: null,
      missionIndex: tally.missionIndex,
      tally,
    });
  };

  entries.forEach((entry, index) => {
    // describeFeed 是 view.speeches 的逐条映射，同序且一一对应
    const speech = view.speeches[index];
    const key = speech ? groupOf(speech, msg).key : currentKey;
    if (speech) currentMissionIndex = speech.missionIndex;
    if (key !== currentKey) {
      flush(currentKey);
      currentKey = key;
    }
    items.push({
      type: "speech",
      key: `speech-${entry.seq}`,
      groupLabel: entry.groupLabel,
      missionIndex: currentMissionIndex,
      entry,
    });
  });
  flush(currentKey);

  // 兜底：一条发言都没有的提议。理论上不存在——每次提议至少带着队长的选人说明——
  // 但真出现了也不该把那次投票吞掉，所以补在末尾并自己带上分组标签
  for (const tally of unflushed.values()) {
    items.push({
      type: "vote",
      key: `vote-${tally.key}`,
      groupLabel: msg.feed.groupProposal(tally.missionIndex + 1, tally.attempt + 1),
      missionIndex: tally.missionIndex,
      tally,
    });
  }

  return items;
}

// ---------------------------------------------------------------------------
// 打字机
// ---------------------------------------------------------------------------

/** 打字动画应在下一条发言出现前结束。 */
export const TYPEWRITER_TARGET_MS = 700;

/** 太长的发言不至于快到看不清，太短的也不至于慢得像卡住 */
export const TYPEWRITER_MIN_STEP_MS = 12;
export const TYPEWRITER_MAX_STEP_MS = 45;

export function typewriterStepMs(length: number): number {
  if (length <= 0) return TYPEWRITER_MAX_STEP_MS;
  const raw = TYPEWRITER_TARGET_MS / length;
  return Math.round(
    Math.min(TYPEWRITER_MAX_STEP_MS, Math.max(TYPEWRITER_MIN_STEP_MS, raw)),
  );
}
