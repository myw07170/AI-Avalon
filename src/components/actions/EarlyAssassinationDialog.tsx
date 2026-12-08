"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useAtomValue, useSetAtom } from "jotai";
import { useMessages } from "@/i18n/useMessages";
import {
  assassinationPromptOpenAtom,
  canStartAssassinationAtom,
  closeAssassinationPromptAtom,
  confirmEarlyAssassinationAtom,
  openAssassinationPromptAtom,
} from "@/store/game";

export function EarlyAssassinationDialog() {
  const available = useAtomValue(canStartAssassinationAtom);
  const open = useAtomValue(assassinationPromptOpenAtom);
  const show = useSetAtom(openAssassinationPromptAtom);
  const cancel = useSetAtom(closeAssassinationPromptAtom);
  const confirm = useSetAtom(confirmEarlyAssassinationAtom);
  const { strike } = useMessages();
  if (!available) return null;

  return (
    <Dialog.Root open={open} onOpenChange={next => next ? show() : cancel()}>
      <Dialog.Trigger asChild>
        <button type="button" className="ui-button assassination-trigger whitespace-nowrap text-mordred">{strike.start}</button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-veil fixed inset-0 z-40 bg-scrim" />
        <Dialog.Content className="dialog-rise ui-surface ui-elevation fixed left-1/2 top-1/2 z-50 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-ink-line p-5">
          <Dialog.Title className="font-display text-xl text-vellum">{strike.start}</Dialog.Title>
          <Dialog.Description className="mt-3 text-sm leading-relaxed text-vellum">{strike.prompt}</Dialog.Description>
          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button type="button" className="ui-button">{strike.cancel}</button>
            </Dialog.Close>
            <button type="button" className="ui-button ui-button-primary" onClick={() => void confirm()}>{strike.confirmStart}</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
