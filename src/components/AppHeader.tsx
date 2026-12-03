"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { LocaleSwitcher } from "@/i18n/LocaleSwitcher";
import { useMessages } from "@/i18n/useMessages";
import { TutorialModal } from "@/components/tutorial/TutorialModal";
import { CrownIcon } from "./HeraldicIcon";

/** Shared navigation stays in document flow; dialogs sit above it. */
export function AppHeader({ leading, actions }: { leading?: ReactNode; actions?: ReactNode }) {
  const msg = useMessages();
  return (
    <header className="ui-header sticky top-0 z-30 flex min-h-[var(--app-header-height)] shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-2 border-b border-ink-line bg-ink px-3 py-2 sm:px-6 sm:py-3">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        {leading}
        <Link href="/" className="flex items-center gap-1.5 text-vellum sm:gap-2.5">
          <CrownIcon className="size-7 sm:size-8" />
          <span className="whitespace-nowrap font-display text-lg font-semibold tracking-[var(--track-2)] sm:text-xl">{msg.app.title}</span>
        </Link>
      </div>
      <nav aria-label={msg.ui.navigation} className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
        {actions}
        <TutorialModal />
        <LocaleSwitcher />
      </nav>
    </header>
  );
}
