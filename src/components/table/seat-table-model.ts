/** 圆桌分别展示身份认知、队长、组队成员和行动进度。刺杀阶段隐藏参与标记以保护阵营信息。 */
import type { Messages } from "@/i18n/messages";
import type { AnyView, PlayerId, Role, SpeechPhase } from "@/lib/game";
import { ROLE_TEAM } from "@/lib/game";
import { describeRole, type SeatTone } from "./role-card-model";

/** idle = 本阶段不需要他动；acting = 还在等他；done = 已经交了 */
export type SeatStatus = "idle" | "acting" | "done";

export interface SeatState {
  id: PlayerId;
  name: string;
  isSelf: boolean;
  /** 身份认知层，一整局不变 */
  tone: SeatTone;
  isLeader: boolean;
  onTeam: boolean;
  status: SeatStatus;
}

export interface TableState {
  seats: SeatState[];
  phaseLabel: string;
  /** 「已投 3 / 7」。不需要计数的阶段为 null */
  progressLabel: string | null;
  /** 环下面那句话：现在在等谁做什么 */
  statusLine: string;
}

/** 并发与顺次阶段各自按公开进度计算已提交座位。 */
function doneIdsOf(view: AnyView): PlayerId[] {
  const waiting = new Set(view.awaitingPlayerIds);

  switch (view.phase) {
    case "ROLE_REVEAL":
    case "TEAM_VOTE":
      return view.players.map((p) => p.id).filter((id) => !waiting.has(id));

    case "MISSION_EXECUTION":
      return (view.proposedTeam ?? []).filter((id) => !waiting.has(id));

    case "PROPOSAL_DISCUSSION":
      // progress.submitted 就是发言游标
      return view.speakingOrder.slice(0, view.progress.submitted);

    // 队长还没出名单；出了就转阶段了，没有"已交"这个中间态
    case "TEAM_BUILDING":
    case "ASSASSINATION":
    case "SETUP":
    case "MISSION_RESULT":
    case "GAME_OVER":
      return [];
  }
}

function nameOf(view: AnyView, id: PlayerId, msg: Messages): string {
  const player = view.players.find((p) => p.id === id);
  return player ? msg.seat.named(id, player.name) : msg.seat.short(id);
}

function statusLineOf(view: AnyView, msg: Messages): string {
  const waiting = view.awaitingPlayerIds;
  const verb = msg.table.verb[view.phase];

  if (view.phase === "GAME_OVER") return msg.table.gameOver;
  if (waiting.length === 0 || !verb) return msg.table.settling;

  // 只等一个人时点名，等一批人时只报数——"谁还没交"是公开的，"谁先交的"不是
  if (waiting.length === 1) {
    const only = waiting[0]!;
    return only === view.selfId
      ? msg.table.yourTurn(verb)
      : msg.table.waitingOne(nameOf(view, only, msg), verb);
  }
  // 观战时 selfId 是 null，那一档的「含你」自然恒 false
  const includesSelf = view.selfId !== null && waiting.includes(view.selfId);
  return msg.table.waitingMany(waiting.length, verb, includesSelf);
}

function progressLabelOf(view: AnyView, msg: Messages): string | null {
  const counter = msg.table.counter[view.phase];
  if (!counter || view.progress.required === 0) return null;
  return msg.table.progress(counter, view.progress.submitted, view.progress.required);
}

/** 落座使用玩家已知标记，观战使用已经翻开的角色。 */
function tonesOf(
  view: AnyView,
  msg: Messages,
  roles: Record<PlayerId, Role> | null,
): Map<PlayerId, SeatTone> {
  if (view.selfId !== null) {
    return new Map(describeRole(view, msg).marks.map((m) => [m.id, m.tone]));
  }

  const tones = new Map<PlayerId, SeatTone>();
  for (const [id, role] of Object.entries(roles ?? {})) {
    tones.set(Number(id), ROLE_TEAM[role] === "EVIL" ? "evil" : "good");
  }
  return tones;
}

/**
 * 第三个参数只有观战局会用上：已翻开座位的身份，见 tonesOf。
 * 落座局传什么都不影响结果（那一支走 describeRole），所以缺省 null。
 */
export function describeTable(
  view: AnyView,
  msg: Messages,
  roles: Record<PlayerId, Role> | null = null,
  speaking: { playerId: PlayerId; phase: SpeechPhase } | null = null,
): TableState {
  const knowledge = tonesOf(view, msg, roles);
  const waiting = new Set(speaking ? [speaking.playerId] : view.awaitingPlayerIds);
  const done = new Set(doneIdsOf(view));
  const team = new Set(view.proposedTeam ?? []);

  const seats: SeatState[] = view.players.map((player) => ({
    id: player.id,
    name: player.name,
    isSelf: player.id === view.selfId,
    tone: knowledge.get(player.id) ?? "plain",
    // TEAM_BUILDING 时队长还没出名单，标出来才知道在等谁
    isLeader: player.id === view.currentLeaderId,
    onTeam: team.has(player.id),
    status: waiting.has(player.id) ? "acting" : done.has(player.id) ? "done" : "idle",
  }));

  return {
    seats,
    phaseLabel: msg.table.phase[speaking?.phase ?? view.phase],
    progressLabel: speaking ? null : progressLabelOf(view, msg),
    statusLine: speaking ? msg.voice.speaker(nameOf(view, speaking.playerId, msg)) : statusLineOf(view, msg),
  };
}
