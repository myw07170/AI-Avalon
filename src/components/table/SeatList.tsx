/**
 * 窄屏下的肖像网格。与圆桌共用标记，十人局也有足够的触控空间。
 *
 * 本文件没有 "use client"：它只被客户端组件渲染，指令由那些文件带。
 */
import type { PlayerId } from "@/lib/game";
import { useMessages } from "@/i18n/useMessages";
import { toDisplaySeatNumber } from "@/lib/seat-number";
import { cn } from "@/lib/utils";
import { SeatBadges, SEAT_TONE_CLASS, type SeatRingMark } from "./SeatRing";
import { SeatAvatar } from "./SeatAvatar";

export interface SeatListProps {
  count: number;
  avatarSeed: number;
  marks?: SeatRingMark[];
  /** 给了才渲染成按钮。不给就是只读列表 */
  onSelect?: (id: PlayerId) => void;
  selectedIds?: readonly PlayerId[];
  isDisabled?: (id: PlayerId) => boolean;
  seatLabel?: (id: PlayerId, mark: SeatRingMark) => string;
}

const DEFAULT_MARK: SeatRingMark = { id: -1, tone: "plain" };

export function SeatList({
  count,
  avatarSeed,
  marks,
  onSelect,
  selectedIds,
  isDisabled,
  seatLabel,
}: SeatListProps) {
  const msg = useMessages();
  const markOf = new Map(marks?.map((m) => [m.id, m]));
  const selected = selectedIds ? new Set(selectedIds) : null;

  return (
    <ul className="mx-auto grid w-full max-w-sm grid-cols-4 gap-2 min-[360px]:grid-cols-5">
      {Array.from({ length: count }, (_, id) => {
        const mark = markOf.get(id) ?? { ...DEFAULT_MARK, id };
        const label = seatLabel?.(id, mark) ?? msg.seat.short(id);
        const pressed = selected?.has(id) ?? mark.tone === "self";
        const disabled = isDisabled?.(id) === true;

        // 选中态用光环，与圆桌上"在队伍里"、SeatGrid 里"已选中"是同一条视觉通道
        const row = cn(
          "relative flex min-h-11 w-full flex-col items-center justify-center gap-1 rounded-lg border px-1 py-1.5",
          "transition-[background-color,border-color,color]",
          SEAT_TONE_CLASS[mark.tone],
          mark.onTeam && "ring-2 ring-brass ring-offset-2 ring-offset-ink",
          onSelect && !disabled && "hover:border-muted hover:text-vellum",
          disabled && "cursor-not-allowed",
        );

        const inner = (
          <>
            <SeatAvatar
              seed={avatarSeed}
              id={id}
              className="size-8 shrink-0"
            />

            <span aria-hidden className="tabular text-center text-xs leading-none">
              {toDisplaySeatNumber(id)}
            </span>
            <SeatBadges mark={mark} />
          </>
        );

        return (
          <li key={id}>
            {onSelect ? (
              <button
                type="button"
                data-tone={mark.tone}
                aria-pressed={pressed}
                aria-label={label}
                disabled={disabled}
                onClick={() => onSelect(id)}
                className={cn("ui-press", row)}
              >
                {inner}
              </button>
            ) : (
              <div role="img" aria-label={label} className={row}>
                {inner}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
