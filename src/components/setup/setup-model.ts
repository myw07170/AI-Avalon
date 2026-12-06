/** 开局界面使用的草稿校验、角色预览与最终配置。 */
import {
  MISSION_TABLE,
  ROLE_TEAM,
  TEAM_SPLIT,
  checkConfig,
  composeRoles,
  createConfig,
  getEvilOptions,
  getFreeEvilSlots,
  isPlayablePlayerCount,
  MAX_PLAYABLE_PLAYERS,
  MIN_PLAYERS,
  EngineError,
  type ConfigIssue,
  type GameConfig,
  type MissionConfig,
  type PlayerId,
  type Role,
} from "@/lib/game";
import type { PersonaSelectionMap } from "@/lib/persona-catalog";

/** 玩家在 SetupScreen 上编辑的东西。除此之外的一切都是推导出来的 */
export interface SetupDraft {
  playerCount: number;
  /** null 表示不落座，全 AI 观战局 */
  humanSeat: PlayerId | null;
  /** getEvilOptions(playerCount) 的下标 */
  evilOptionIndex: number;
  /** 人类玩家偏好的角色；null 表示仍按随机发牌 */
  rolePreference: Role | null;
  /** 只记录用户明确指定的 AI 人设；缺席的座位在开局时随机补齐 */
  personaSelections: PersonaSelectionMap;
}

export interface SetupPreview {
  /** 0 表示该人数配置固定，UI 不要渲染编辑器 */
  freeEvilSlots: number;
  evilOptions: Role[][];
  /** 当前选中的那一组自由位。配置固定时是空数组 */
  selectedEvil: Role[];
  roles: Role[];
  split: { good: number; evil: number };
  missions: MissionConfig[];
  /** 拦开局 */
  errors: ConfigIssue[];
  /** 只提示，不拦——莫德雷德用在 7/8 人局就是这种情况 */
  warnings: ConfigIssue[];
  canStart: boolean;
}

/** 默认 7 人：第一个有自由位的人数，一上来就能看见角色配置区在做什么 */
export const DEFAULT_PLAYER_COUNT = 7;

/** 从完整的推荐角色表中抽出可调整的坏人组合。 */
export function presetOptionIndex(playerCount: number): number {
  if (!isPlayablePlayerCount(playerCount)) return 0;

  // createConfig 而不是直接读 ROLE_PRESETS：后者是个可变的导出对象，
  // 交给调用方就等于把引擎的表暴露在外面
  const preset = createConfig(playerCount).roles;
  const index = getEvilOptions(playerCount).findIndex(
    (option) => sameRoles(composeRoles(playerCount, option), preset),
  );
  return index >= 0 ? index : 0;
}

/** 两份 roles 是否等价。composeRoles 的输出已按 ROLE_ORDER 归一，逐项比即可 */
function sameRoles(a: readonly Role[], b: readonly Role[]): boolean {
  return a.length === b.length && a.every((role, i) => role === b[i]);
}

export function defaultDraft(playerCount: number = DEFAULT_PLAYER_COUNT): SetupDraft {
  return {
    playerCount,
    humanSeat: 0,
    evilOptionIndex: presetOptionIndex(playerCount),
    rolePreference: null,
    personaSelections: {},
  };
}

/** 更换人数时重置对应的角色组合和座位，避免带入旧人数的无效值。 */
export function withPlayerCount(draft: SetupDraft, playerCount: number): SetupDraft {
  if (playerCount === draft.playerCount) return draft;
  return { ...defaultDraft(playerCount), rolePreference: draft.rolePreference };
}

/** 换自由位组合。越界下标当作 0，不让一次误操作把界面卡在非法态 */
export function withEvilOption(draft: SetupDraft, index: number): SetupDraft {
  const options = isPlayablePlayerCount(draft.playerCount)
    ? getEvilOptions(draft.playerCount)
    : [];
  const safe = index >= 0 && index < options.length ? index : 0;
  return { ...draft, evilOptionIndex: safe };
}

/** 设置人类角色偏好。不存在于当前牌池里的角色开局时视为随机，但选择本身保留 */
export function withRolePreference(draft: SetupDraft, role: Role | null): SetupDraft {
  return { ...draft, rolePreference: role };
}

/**
 * 点座位。点已经坐着的那个 = 起身，变成全 AI 观战局。
 * 越界座位一律当作起身，而不是静默钳到边界。
 */
export function withHumanSeat(draft: SetupDraft, seat: PlayerId): SetupDraft {
  const inRange = Number.isInteger(seat) && seat >= 0 && seat < draft.playerCount;
  const next = !inRange || draft.humanSeat === seat ? null : seat;
  const changed = { ...draft, humanSeat: next };
  return { ...changed, personaSelections: normalizePersonaSelections(changed) };
}

/** 起身观战或坐回默认座位，草稿中的模式由 humanSeat 表示。 */
export function withSpectator(draft: SetupDraft): SetupDraft {
  return draft.humanSeat === null ? draft : { ...draft, humanSeat: null };
}

export function withSeat(draft: SetupDraft): SetupDraft {
  return draft.humanSeat === null ? withHumanSeat(draft, 0) : draft;
}

export function aiSeatsOf(draft: Pick<SetupDraft, "playerCount" | "humanSeat">): PlayerId[] {
  return Array.from({ length: draft.playerCount }, (_, seat) => seat).filter(
    (seat) => seat !== draft.humanSeat,
  );
}

/**
 * 丢掉越界、人类座位与重复 ID，只保留每个 ID 最先出现的 AI 座位。
 * 正常 UI 操作不会造出脏值；这层用于草稿形状变更与以后可能增加的导入入口。
 */
export function normalizePersonaSelections(draft: SetupDraft): PersonaSelectionMap {
  const aiSeats = new Set(aiSeatsOf(draft));
  const usedIds = new Set<string>();
  const normalized: Partial<Record<PlayerId, string>> = {};
  for (const [rawSeat, personaId] of Object.entries(draft.personaSelections)) {
    const seat = Number(rawSeat);
    if (!aiSeats.has(seat) || !personaId || usedIds.has(personaId)) continue;
    normalized[seat] = personaId;
    usedIds.add(personaId);
  }
  return normalized;
}

export function withPersonaSelection(
  draft: SetupDraft,
  seat: PlayerId,
  personaId: string | null,
): SetupDraft {
  if (!aiSeatsOf(draft).includes(seat)) return draft;
  const personaSelections = { ...normalizePersonaSelections(draft) };
  if (personaId === null) {
    delete personaSelections[seat];
  } else {
    const usedByAnotherSeat = Object.entries(personaSelections).some(
      ([rawSeat, selected]) => Number(rawSeat) !== seat && selected === personaId,
    );
    if (usedByAnotherSeat) return draft;
    personaSelections[seat] = personaId;
  }
  return { ...draft, personaSelections };
}

export function clearPersonaSelections(draft: SetupDraft): SetupDraft {
  return Object.keys(draft.personaSelections).length === 0
    ? draft
    : { ...draft, personaSelections: {} };
}

/** 当前草稿选中的那一组自由位。配置固定或人数非法时是空数组 */
function selectedEvilOf(draft: SetupDraft, options: Role[][]): Role[] {
  const option = options[draft.evilOptionIndex] ?? options[0];
  return option ? [...option] : [];
}

/** 交给引擎的有效偏好。所选角色不在本局牌池时，按随机发牌处理 */
export function effectiveRolePreference(
  draft: Pick<SetupDraft, "rolePreference">,
  roles: readonly Role[],
): Role | null {
  return draft.rolePreference !== null && roles.includes(draft.rolePreference)
    ? draft.rolePreference
    : null;
}

/** 先验证人数，再调用依赖受支持人数的引擎配置函数。 */
export function previewSetup(draft: SetupDraft): SetupPreview {
  const { playerCount } = draft;

  if (!isPlayablePlayerCount(playerCount)) {
    return {
      freeEvilSlots: 0,
      evilOptions: [],
      selectedEvil: [],
      roles: [],
      split: { good: 0, evil: 0 },
      missions: [],
      errors: [{
        severity: "error",
        code: "PLAYER_COUNT_UNSUPPORTED",
        params: { min: MIN_PLAYERS, max: MAX_PLAYABLE_PLAYERS, playerCount },
      }],
      warnings: [],
      canStart: false,
    };
  }

  const evilOptions = getEvilOptions(playerCount);
  const selectedEvil = selectedEvilOf(draft, evilOptions);
  const roles = composeRoles(playerCount, selectedEvil);

  // seed 在这里无所谓：checkConfig 不看它。真正的种子在 finalizeConfig 才定
  const config = candidateConfig(playerCount, roles, 0);
  const issues = checkConfig(config);
  const errors = issues.filter((i) => i.severity === "error");

  return {
    freeEvilSlots: getFreeEvilSlots(playerCount),
    evilOptions,
    selectedEvil,
    roles,
    split: splitOf(playerCount),
    missions: missionsOf(playerCount),
    errors,
    warnings: issues.filter((i) => i.severity === "warning"),
    // 【warning 不拦开局】莫德雷德在 7/8 人局是平衡性建议，不是规则
    canStart: errors.length === 0,
  };
}

/** 构造供 checkConfig 检查的未验证配置。创建正式配置时才抛出无效输入。 */
function candidateConfig(playerCount: number, roles: Role[], seed: number): GameConfig {
  return {
    playerCount,
    roles,
    missions: missionsOf(playerCount),
    maxRejects: createConfig(playerCount).maxRejects,
    forcePassOnLastAttempt: false,
    seed,
  };
}

function splitOf(playerCount: number): { good: number; evil: number } {
  const split = TEAM_SPLIT[playerCount];
  return split ? { good: split.good, evil: split.evil } : { good: 0, evil: 0 };
}

function missionsOf(playerCount: number): MissionConfig[] {
  return (MISSION_TABLE[playerCount] ?? []).map((m) => ({ ...m }));
}

/** 调用方在开局操作时选定种子，避免每局使用相同种子，并保持首屏水合稳定。 */
export function finalizeConfig(draft: SetupDraft, seed: number): GameConfig {
  const preview = previewSetup(draft);
  if (!preview.canStart) throw new EngineError("配置非法", "CONFIG_INVALID", { issues: preview.errors });
  return createConfig(draft.playerCount, { roles: preview.roles, seed });
}

/** 角色列表折成「忠臣 ×2」这种可读形式，按 ROLE_ORDER 的顺序 */
export interface RoleTally {
  role: Role;
  count: number;
  team: "GOOD" | "EVIL";
}

export function tallyRoles(roles: readonly Role[]): RoleTally[] {
  const tally: RoleTally[] = [];
  for (const role of roles) {
    const last = tally.at(-1);
    if (last?.role === role) {
      last.count += 1;
      continue;
    }
    tally.push({ role, count: 1, team: ROLE_TEAM[role] });
  }
  return tally;
}
