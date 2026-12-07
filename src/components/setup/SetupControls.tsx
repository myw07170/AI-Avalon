"use client";

import type { Dispatch, SetStateAction } from "react";
import { useAtom } from "jotai";
import * as Dialog from "@radix-ui/react-dialog";
import * as Popover from "@radix-ui/react-popover";
import { UserLlmSettingsDialog } from "@/components/account/UserLlmSettingsDialog";
import { MetalIcon } from "@/components/HeraldicIcon";
import { useMessages } from "@/i18n/useMessages";
import { ROLE_ORDER, type Role } from "@/lib/game";
import { cn } from "@/lib/utils";
import { aiModeAtom } from "@/store/game";
import { PersonaLibrary } from "./PersonaLibrary";
import {
  aiSeatsOf,
  clearPersonaSelections,
  withPersonaSelection,
  withRolePreference,
  type SetupDraft,
} from "./setup-model";

const controlClass =
  "flex min-h-14 w-full min-w-0 items-center gap-3 rounded-lg border border-ink-line bg-ink px-3 py-2 text-left transition-colors hover:border-brass hover:text-vellum";

interface DraftProps {
  draft: SetupDraft;
  onDraftChange: Dispatch<SetStateAction<SetupDraft>>;
}

interface SetupControlsProps extends DraftProps {
  roles: readonly Role[];
}

export function SetupControls({ draft, onDraftChange, roles }: SetupControlsProps) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <PersonaSettingsDialog draft={draft} onDraftChange={onDraftChange} />
      <RolePreferencePicker draft={draft} onDraftChange={onDraftChange} roles={roles} />
      <ModelCallSwitch />
      <UserLlmSettingsDialog />
    </div>
  );
}

function PersonaSettingsDialog({ draft, onDraftChange }: DraftProps) {
  const msg = useMessages();
  const aiSeats = aiSeatsOf(draft);
  const selectedCount = aiSeats.filter(
    (seat) => draft.personaSelections[seat] !== undefined,
  ).length;

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={msg.setup.personaField}
          className={controlClass}
        >
          <MetalIcon kind="ai" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs text-vellum">
              {msg.setup.personaField}
            </span>
            <span className="tabular block truncate text-[11px] text-muted">
              {msg.setup.personaCount(selectedCount, aiSeats.length)}
            </span>
          </span>
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="dialog-veil fixed inset-0 z-40 bg-scrim " />
        <Dialog.Content
          className={cn(
            "dialog-rise fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2",
            "flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-5xl flex-col overflow-hidden",
            "rounded-2xl border border-ink-line ui-surface ui-elevation",
          )}
        >
          <header className="shrink-0 border-b border-ink-line px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
            <div className="pr-12">
              <Dialog.Title className="-mr-[var(--track-1)] font-display text-2xl tracking-[var(--track-1)] text-vellum sm:text-3xl">
                {msg.setup.personaField}
              </Dialog.Title>
              <Dialog.Description className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                {msg.setup.personaDialogDescription}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={msg.setup.personaCloseAria}
                className="absolute right-4 top-4 grid size-11 place-content-center rounded-lg border border-ink-line text-xl text-muted transition-colors hover:border-muted hover:text-vellum"
              >
                <span aria-hidden>×</span>
              </button>
            </Dialog.Close>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">
            <PersonaLibrary
              aiSeats={aiSeats}
              selections={draft.personaSelections}
              onSelect={(seat, personaId) =>
                onDraftChange((current) => withPersonaSelection(current, seat, personaId))
              }
              onClearAll={() => onDraftChange(clearPersonaSelections)}
            />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function RolePreferencePicker({ draft, onDraftChange, roles }: SetupControlsProps) {
  const msg = useMessages();
  const selected = draft.rolePreference;
  const missing = selected !== null && !roles.includes(selected);
  const label = selected === null ? msg.setup.rolePreferenceRandom : msg.roles[selected].label;

  const choose = (role: Role | null) => {
    onDraftChange((current) => withRolePreference(current, role));
  };

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={msg.setup.rolePreferenceChooseAria(label)}
          className={cn(controlClass, missing && "border-brass-line")}
        >
          <MetalIcon kind="dice" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs text-vellum">
              {msg.setup.rolePreferenceField}
            </span>
            <span className="block text-pretty text-[11px] text-muted">
              {missing ? msg.setup.rolePreferenceMissing(label) : label}
            </span>
          </span>
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          collisionPadding={8}
          className="popover-float z-50 max-h-[var(--radix-popover-content-available-height)] w-[min(18rem,calc(100vw-1rem))] overflow-y-auto rounded-lg border border-ink-line ui-surface p-2 text-sm ui-elevation outline-none"
        >
          <div
            role="radiogroup"
            aria-label={msg.setup.rolePreferenceField}
            className="grid gap-1"
          >
            <RolePreferenceOption
              checked={selected === null}
              onSelect={() => choose(null)}
              label={msg.setup.rolePreferenceRandom}
            />
            {ROLE_ORDER.map((role) => (
              <RolePreferenceOption
                key={role}
                checked={selected === role}
                onSelect={() => choose(role)}
                label={msg.roles[role].label}
                muted={!roles.includes(role)}
              />
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function RolePreferenceOption({
  checked,
  onSelect,
  label,
  muted = false,
}: {
  checked: boolean;
  onSelect: () => void;
  label: string;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        "flex min-h-10 w-full items-center justify-between rounded-md px-3 text-left transition-colors",
        checked ? "ui-selected bg-brass-soft text-vellum" : "text-muted hover:bg-ink hover:text-vellum",
        muted && !checked && "text-muted",
      )}
    >
      <span className="truncate">{label}</span>
      {checked && <span className="ml-3 text-brass" aria-hidden>✓</span>}
    </button>
  );
}

function ModelCallSwitch() {
  const [aiMode, setAiMode] = useAtom(aiModeAtom);
  const msg = useMessages();
  const enabled = aiMode === "remote";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={msg.setup.modelCallsAria}
      onClick={() => setAiMode(enabled ? "mock" : "remote")}
      className={cn(controlClass, "xl:max-2xl:gap-1.5 xl:max-2xl:px-2", enabled && "border-brass-line")}
    >
      <MetalIcon kind="watch" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs text-vellum">
          {msg.setup.modelCallsField}
        </span>
        <span className="block text-pretty text-[11px] text-muted">
          {enabled ? msg.setup.modelCallsOn : msg.setup.modelCallsOff}
        </span>
      </span>
      <span
        aria-hidden
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full border transition-colors",
          enabled ? "border-brass bg-brass-soft" : "border-ink-line bg-ink-raised",
        )}
      >
        <span
          className={cn(
            "absolute top-1/2 size-4 -translate-y-1/2 rounded-full bg-vellum transition-transform",
            enabled ? "translate-x-5" : "translate-x-1",
          )}
        />
      </span>
    </button>
  );
}
