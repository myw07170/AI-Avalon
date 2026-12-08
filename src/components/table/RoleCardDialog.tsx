"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useAtomValue } from "jotai";
import { IdCard } from "lucide-react";
import { useMessages } from "@/i18n/useMessages";
import { cn } from "@/lib/utils";
import { seatAvatarSeedAtom, viewAtom } from "@/store/game";
import { RoleCardFace } from "./RoleCardFace";
import { RoleKnowledge } from "./RoleKnowledge";
import { describeRole } from "./role-card-model";

export function RoleCardDialog() {
  const { role } = useMessages();

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" className="ui-button" aria-label={role.cardTitle} title={role.cardTitle}>
          <IdCard className="size-5 shrink-0 text-brass" aria-hidden />
          <span className="hidden whitespace-nowrap lg:inline">{role.cardTitle}</span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-veil fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content
          className={cn(
            "dialog-rise fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2",
            "flex max-h-[calc(100dvh-1rem)] w-[min(32rem,calc(100vw-1rem))] flex-col overflow-hidden",
            "rounded-lg border border-ink-line ui-surface ui-elevation outline-none",
          )}
        >
          <RoleCardDetails />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function RoleCardDetails() {
  const msg = useMessages();
  const view = useAtomValue(viewAtom);
  const avatarSeed = useAtomValue(seatAvatarSeedAtom);
  if (!view || view.selfId === null) return null;
  const brief = describeRole(view, msg);

  return (
    <>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-ink-line px-4 py-3 sm:px-5">
        <div>
          <Dialog.Title className="font-display text-xl tracking-[var(--track-1)] text-vellum">
            {msg.role.cardTitle}
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-xs text-muted">
            {msg.role.seatLine(view.players.length, view.selfId)}
          </Dialog.Description>
        </div>
        <Dialog.Close asChild>
          <button
            type="button"
            aria-label={msg.role.closeCard}
            className="grid size-11 shrink-0 place-content-center rounded-lg border border-ink-line text-xl text-muted transition-colors hover:border-muted hover:text-vellum"
          >
            <span aria-hidden>×</span>
          </button>
        </Dialog.Close>
      </header>
      <div className="min-h-0 space-y-6 overflow-y-auto overscroll-contain p-4 sm:p-5">
        <div className="mx-auto aspect-[4/5] w-full max-w-xs">
          <RoleCardFace brief={brief} />
        </div>
        <RoleKnowledge view={view} brief={brief} avatarSeed={avatarSeed} />
      </div>
    </>
  );
}
