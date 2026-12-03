"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState } from "react";
import { useMessages } from "@/i18n/useMessages";
import { purchaseLinkSchema, type PurchaseLink } from "@/lib/credits/model";
import { useOptionalAuthSession, useAuthSession } from "./AuthGate";

export function CreditPurchase() {
  const auth = useOptionalAuthSession();
  return auth ? <PurchaseDialog key={auth.user.id} /> : null;
}

function PurchaseDialog() {
  const { credits, refreshCredits, creditsLoading } = useAuthSession();
  const msg = useMessages();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<PurchaseLink | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  const canPurchase = credits?.watcha?.status === "available" && credits.watcha.purchaseAvailable;

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!open || !link) return;
    let lastRefresh = 0;
    function refreshOnReturn() {
      if (document.visibilityState !== "visible" || Date.now() - lastRefresh < 500) return;
      lastRefresh = Date.now();
      void refreshCredits();
    }
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [open, link, refreshCredits]);

  async function loadLink() {
    request.current?.abort();
    const next = new AbortController();
    request.current = next;
    setLink(null);
    setFailed(false);
    setLoading(true);
    try {
      const response = await fetch("/api/credits/purchase", { method: "POST", cache: "no-store", signal: next.signal });
      if (!response.ok) {
        if (response.status === 409) void refreshCredits();
        throw new Error();
      }
      const purchase = purchaseLinkSchema.parse(await response.json());
      if (!next.signal.aborted) setLink(purchase);
    } catch {
      if (!next.signal.aborted) setFailed(true);
    } finally {
      if (!next.signal.aborted) setLoading(false);
    }
  }

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) void loadLink();
    else request.current?.abort();
  }

  if (!canPurchase && !open) return null;

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      {canPurchase && <Dialog.Trigger asChild>
        <button type="button" className="ui-button">{msg.auth.buyCredits}</button>
      </Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-veil fixed inset-0 z-[60] bg-scrim" />
        <Dialog.Content className="dialog-rise ui-surface ui-elevation fixed left-1/2 top-1/2 z-[70] max-h-[calc(100dvh-1rem)] w-[min(27rem,calc(100vw-1rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-ink-line p-5 text-sm outline-none">
          <Dialog.Title className="pr-12 font-display text-xl text-vellum">{msg.auth.buyCredits}</Dialog.Title>
          <Dialog.Description className="mt-2 pr-12 text-muted">{msg.auth.purchaseDescription}</Dialog.Description>
          <Dialog.Close asChild>
            <button type="button" aria-label={msg.auth.closePurchaseAria} className="ui-button absolute right-4 top-4 size-11 p-0">×</button>
          </Dialog.Close>
          <div className="mt-4 grid gap-3">
            {loading ? <p role="status" className="text-muted">{msg.auth.purchaseLoading}</p> :
              link && canPurchase ? <>
                {link.qrCodeUrl && (
                  // The provider supplies an expiring QR image. Keep it out of the image optimization cache.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={link.qrCodeUrl} alt={msg.auth.purchaseQr} width={164} height={164} referrerPolicy="no-referrer" className="rounded-lg bg-white" />
                )}
                <a href={link.url} target={link.url.startsWith("alipays:") ? undefined : "_blank"} rel="noopener noreferrer" className="ui-button ui-button-primary">
                  {msg.auth.openCheckout}
                </a>
              </> : <>
                <p role="alert" className="text-muted">{msg.auth.purchaseUnavailable}</p>
                {failed && canPurchase && <button type="button" className="ui-button" onClick={() => void loadLink()}>{msg.auth.retryPurchase}</button>}
              </>}
            {credits && <p aria-live="polite" className="tabular text-muted">{credits.watcha?.status === "unavailable"
              ? msg.auth.localCredits(credits.gamesRemaining) : msg.auth.creditsTotal(credits.gamesRemaining)}</p>}
            <button type="button" className="ui-button" disabled={creditsLoading} onClick={() => void refreshCredits()}>{msg.auth.refreshCredits}</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
