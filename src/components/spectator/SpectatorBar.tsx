"use client";

/**
 * 观战的节奏条：暂停 / 继续、四档速度。
 *
 * 【为什么只有观战需要它】落座时每一轮都会停在你的操作面板上，节奏由你自己定；
 * 观战没有任何一处会等人，一局要么太慢看不完、要么太快跟不上。这是观战屏上
 * 唯一可交互的东西（翻牌之外），少了它这一屏就是个只能干瞪眼的视频。
 *
 * 【中止不从这里走】`abortAtom` 故意不导出（store 文件头）。这里给的是暂停，
 * 「退出观战」仍然走 resetGameAtom——那是唯一受控的出口。
 */
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useMessages } from "@/i18n/useMessages";
import { cn } from "@/lib/utils";
import { paceMsAtom, pausedAtom, runStatusAtom, togglePauseAtom } from "@/store/game";
import { PACE_OPTIONS, paceKeyOf } from "./spectator-model";

export function SpectatorBar() {
  const [paceMs, setPaceMs] = useAtom(paceMsAtom);
  const paused = useAtomValue(pausedAtom);
  const status = useAtomValue(runStatusAtom);
  const togglePause = useSetAtom(togglePauseAtom);
  const msg = useMessages();

  const active = paceKeyOf(paceMs);

  return (
    <div className="flex w-full min-w-0 flex-wrap items-center justify-center gap-2 rounded-lg bg-ink-raised p-2 lg:justify-start lg:bg-transparent lg:p-0">
      <button
        type="button"
        onClick={() => togglePause()}
        aria-pressed={paused}
        disabled={status === "interrupted"}
        className={cn(
          "ui-press min-h-11 rounded-lg border px-3 py-2 text-sm font-medium",
          paused
            ? "ui-button-primary"
            : "border-ink-line bg-ink text-vellum hover:border-muted",
        )}
      >
        {paused ? msg.spectator.resume : msg.spectator.pause}
      </button>

      {/* 与 SetupScreen 的几组开关同一个做法：互斥单选用 radiogroup，
          读屏软件才报得出"4 选 2"，切换按钮报不出来 */}
      <div
        role="radiogroup"
        aria-label={msg.spectator.pauseField}
        className="flex min-w-0 flex-wrap justify-center gap-1.5"
      >
        {PACE_OPTIONS.map((option) => (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={option.key === active}
            onClick={() => setPaceMs(option.ms)}
            className={cn(
              "ui-press min-h-11 min-w-11 rounded-lg border px-2 py-1.5 text-xs sm:px-3 sm:text-sm",
              option.key === active
                ? "border-brass-line bg-ink-raised text-brass"
                : "border-ink-line bg-ink-raised text-muted hover:border-muted hover:text-vellum",
            )}
          >
            {msg.spectator.pace[option.key]}
          </button>
        ))}
      </div>
    </div>
  );
}
