"use client";

import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { LogOut, UserCircle } from "lucide-react";
import { useMessages } from "@/i18n/useMessages";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useAuthSession, useOptionalAuthSession } from "./AuthGate";
import { CreditPurchase } from "./CreditPurchase";
import { MetalIcon } from "@/components/HeraldicIcon";

export function AccountButton() {
  const session = useOptionalAuthSession();
  const msg = useMessages();
  if (session) return <AccountDialog key={session.user.id} />;

  return (
    <button type="button" disabled aria-label={msg.auth.localMode} title={msg.auth.localModeNote}
      className="ui-button min-w-11 px-2.5 text-muted">
      <UserCircle className="size-5 text-brass" aria-hidden />
      <span className="hidden lg:inline">{msg.auth.localMode}</span>
    </button>
  );
}

function AccountDialog() {
  const { email, credits, creditsLoading, creditsError, refreshCredits } = useAuthSession();
  const msg = useMessages();
  const [busy, setBusy] = useState<"password" | "signOut" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const paidUnavailable = credits?.watcha?.status === "unavailable";
  const creditLine = credits
    ? paidUnavailable ? msg.auth.localCredits(credits.gamesRemaining) : msg.auth.creditsTotal(credits.gamesRemaining)
    : creditsLoading
      ? msg.auth.creditsLoading
      : creditsError ?? msg.auth.creditsUnavailable;

  async function requestPasswordReset() {
    setBusy("password");
    setNotice(null);
    setError(null);
    const { error: resetError } = await createSupabaseBrowserClient().auth.resetPasswordForEmail(
      email,
      { redirectTo: `${window.location.origin}/auth/callback?next=/account/update-password` },
    );
    setBusy(null);
    if (resetError) {
      setError(resetError.message);
      return;
    }
    setNotice(msg.auth.passwordResetSent);
  }

  async function signOut() {
    setBusy("signOut");
    setNotice(null);
    setError(null);
    await createSupabaseBrowserClient().auth.signOut();
    setBusy(null);
  }

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={msg.auth.accountInfo}
          title={msg.auth.accountInfo}
          className="ui-button h-11 min-w-11 px-2.5 py-1 text-left"
        >
          <UserCircle className="size-5 shrink-0 text-brass" aria-hidden />
          <span className="hidden max-w-44 lg:block">
            <span className="block truncate text-xs text-vellum">{email}</span>
            <span className="tabular block truncate text-[11px] text-muted">{creditLine}</span>
          </span>
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="dialog-veil fixed inset-0 z-40 bg-scrim " />
        <Dialog.Content
          className={cn(
            "dialog-rise fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-1rem)] w-[min(32rem,calc(100vw-1rem))]",
            "-translate-x-1/2 -translate-y-1/2",
            "overflow-y-auto rounded-lg border border-ink-line ui-surface p-5 text-sm ui-elevation outline-none",
          )}
        >
          <div className="pr-12">
            <Dialog.Title className="font-display text-xl tracking-[var(--track-1)] text-vellum">
              {msg.auth.accountInfo}
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-relaxed text-muted">
              {msg.auth.accountDialogDescription}
            </Dialog.Description>
          </div>

          <Dialog.Close asChild>
            <button
              type="button"
              aria-label={msg.auth.accountCloseAria}
              className="absolute right-4 top-4 grid size-11 place-content-center rounded-lg border border-ink-line text-xl text-muted transition-colors hover:border-muted hover:text-vellum"
            >
              <span aria-hidden>×</span>
            </button>
          </Dialog.Close>

          <p className="mt-5 text-xs text-muted">{msg.auth.email}</p>
          <p className="mt-1 break-all text-vellum">{email}</p>

          <div className="mt-4 rounded-lg border border-ink-line bg-ink px-3 py-2">
            <p aria-live="polite" className={credits ? "tabular text-vellum" : "text-xs text-muted"}>{creditLine}</p>
            {paidUnavailable && <p className="mt-1 text-xs text-muted">{msg.auth.paidCreditsUnavailable}</p>}
            {credits?.watcha && (
              <div className="mt-2 flex flex-wrap gap-2">
                <CreditPurchase />
                <button type="button" className="ui-button" disabled={creditsLoading} onClick={() => void refreshCredits()}>{msg.auth.refreshCredits}</button>
              </div>
            )}
          </div>

          {notice && <p className="mt-3 text-xs leading-relaxed text-success">{notice}</p>}
          {error && (
            <p role="alert" className="mt-3 text-xs leading-relaxed text-mordred">
              {msg.auth.errorPrefix(error)}
            </p>
          )}

          <div className="mt-4 grid gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={requestPasswordReset}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-ink-line px-3 text-sm text-muted transition-colors hover:border-brass hover:text-vellum disabled:cursor-not-allowed"
            >
              <MetalIcon kind="key" className="size-6" />
              {busy === "password" ? msg.auth.sendingPasswordReset : msg.auth.changePassword}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={signOut}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-ink-line px-3 text-sm text-muted transition-colors hover:border-mordred hover:text-vellum disabled:cursor-not-allowed"
            >
              <LogOut className="size-4" aria-hidden />
              {busy === "signOut" ? msg.auth.signingOut : msg.auth.signOut}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
