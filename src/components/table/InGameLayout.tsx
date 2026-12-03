import type { ReactNode } from "react";

/**
 * 宽屏让发言和操作共用常驻右栏，窄屏把操作放在发言之前。
 * 节奏条（若有）在窄屏紧跟圆桌状态，任务栏随后。
 */
export function InGameLayout({
  table,
  toolbar,
  missions,
  conversation,
  controls,
  history,
}: {
  table: ReactNode;
  toolbar?: ReactNode;
  missions: ReactNode;
  conversation: ReactNode;
  controls: ReactNode;
  history: ReactNode;
}) {
  return (
    <main
      className={
        "mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-5 " +
        "sm:gap-5 sm:py-7 lg:mx-0 lg:grid lg:min-h-[calc(100dvh-var(--app-header-height))] lg:max-w-none " +
        "lg:grid-cols-[minmax(0,1.35fr)_minmax(23rem,1fr)] lg:grid-rows-[auto_auto_1fr] " +
        "lg:items-start lg:gap-0 lg:px-0 lg:py-0"
      }
    >
      <div className="min-w-0 lg:col-start-1 lg:row-start-1 lg:mx-auto lg:w-full lg:max-w-3xl lg:px-8 lg:pt-6">
        {table}
      </div>

      <aside className="contents lg:sticky lg:top-[var(--app-header-height)] lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:flex lg:h-[calc(100dvh-var(--app-header-height))] lg:min-w-0 lg:flex-col lg:self-start lg:border-l lg:border-ink-line lg:bg-ink-raised">
        {toolbar && (
          <div className="order-1 min-w-0 lg:shrink-0 lg:border-b lg:border-ink-line lg:px-5 lg:py-3">
            {toolbar}
          </div>
        )}
        <div className="order-3 min-w-0 empty:hidden lg:shrink-0">
          {controls}
        </div>
        <div className="order-4 min-w-0 lg:min-h-0 lg:flex-1">
          {conversation}
        </div>
      </aside>

      <div className="order-2 min-w-0 lg:col-start-1 lg:row-start-2 lg:mx-auto lg:w-full lg:max-w-3xl lg:px-8 lg:pt-5">
        {missions}
      </div>
      <div className="order-5 flex min-w-0 flex-col items-center gap-5 lg:col-start-1 lg:row-start-3 lg:mx-auto lg:w-full lg:max-w-3xl lg:px-8 lg:pt-5 lg:pb-8">
        {history}
      </div>
    </main>
  );
}
