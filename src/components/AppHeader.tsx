"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { LocaleSwitcher } from "@/i18n/LocaleSwitcher";
import { useMessages } from "@/i18n/useMessages";
import { cn } from "@/lib/utils";
import { TutorialModal } from "@/components/tutorial/TutorialModal";
import { CrownIcon, MetalIcon } from "./HeraldicIcon";

/** Shared navigation stays in document flow; dialogs sit above it. */
export function AppHeader({ account, actions, playing = false }: {
  account?: ReactNode;
  actions?: ReactNode;
  playing?: boolean;
}) {
  const msg = useMessages();
  const pathname = usePathname();
  return (
    <header className="ui-header sticky top-0 z-30 flex min-h-[var(--app-header-height)] shrink-0 items-center gap-2 border-b border-ink-line bg-ink px-3 py-2 sm:px-6 sm:py-3">
      <Link href="/" aria-label={msg.app.title} className="mr-auto flex shrink-0 items-center gap-1.5 text-vellum sm:gap-2.5">
        <CrownIcon className="size-7 sm:size-8" />
        <span className={cn("whitespace-nowrap font-display text-lg font-semibold tracking-[var(--track-2)] sm:text-xl",
          actions ? "max-sm:sr-only" : "max-[360px]:sr-only")}>{msg.app.title}</span>
      </Link>
      {actions && <div className="ui-game-actions flex items-center justify-end gap-2">{actions}</div>}
      <nav aria-label={msg.ui.navigation} className="flex items-center gap-1.5 sm:gap-2">
        {account && (
          <Link href="/reviews" aria-label={msg.history.title} title={msg.history.title}
            aria-current={pathname === "/reviews" ? "page" : undefined}
            target={playing ? "_blank" : undefined} rel={playing ? "noopener" : undefined}
            className="ui-button max-sm:px-2.5 aria-[current=page]:border-brass aria-[current=page]:text-brass">
            <MetalIcon kind="history" className="size-6" />
            <span className={actions ? "hidden md:inline" : "hidden sm:inline"}>{msg.history.title}</span>
          </Link>
        )}
        <TutorialModal />
        <LocaleSwitcher />
        {account}
      </nav>
    </header>
  );
}
