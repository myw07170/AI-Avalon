"use client";

import { useCallback, useEffect, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import * as Dialog from "@radix-ui/react-dialog";
import { Menu, X, LogOut, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { LocaleGate } from "@/i18n/LocaleGate";
import { useMessages } from "@/i18n/useMessages";
import { isClientAuthRequired } from "@/lib/supabase/config";
import { hydrateVoiceAtom, isSpectatingAtom, restartGameAtom, runStatusAtom, saveAndExitAtom, toggleVoiceAtom, voiceEnabledAtom } from "@/store/game";
import { AiCallError } from "@/components/actions/AiCallError";
import { ActionPanel } from "@/components/actions/ActionPanel";
import { cn } from "@/lib/utils";
import { AppHeader } from "./AppHeader";
import { GameOverPanel } from "@/components/review/GameOverPanel";
import { InGameLayout } from "@/components/table/InGameLayout";
import { MissionTrack } from "@/components/table/MissionTrack";
import { RoleCard } from "@/components/table/RoleCard";
import { SeatTable } from "@/components/table/SeatTable";
import { SpeechFeed } from "@/components/timeline/SpeechFeed";
import { SetupScreen } from "@/components/setup/SetupScreen";
import { SpectatorIntro } from "@/components/spectator/SpectatorIntro";
import { SpectatorTable } from "@/components/spectator/SpectatorTable";
import { TeamDraftProvider } from "@/components/actions/TeamDraftContext";
import { AssassinationDraftProvider } from "@/components/actions/AssassinationDraftContext";
import { VoteMatrix } from "@/components/timeline/VoteMatrix";
import { AuthGate, useOptionalAuthSession } from "@/components/account/AuthGate";
import { ReviewHistoryProvider } from "@/components/account/ReviewHistory";
import { RecoveryBoundary } from "./RecoveryBoundary";
import { AccountSidebar, LocalAccountSidebar } from "@/components/account/AccountSidebar";
import { defaultDraft, type SetupDraft } from "@/components/setup/setup-model";
import { readSavedAccountSidebarCollapsed, saveAccountSidebarCollapsed } from "@/components/account/account-sidebar-state";

export function GameShell() {
  return <><LocaleGate /><AuthGate><RecoveryBoundary><Screen /></RecoveryBoundary></AuthGate></>;
}

function Screen() {
  const session = useOptionalAuthSession();
  const status = useAtomValue(runStatusAtom);
  const spectating = useAtomValue(isSpectatingAtom);
  const reset = useSetAtom(restartGameAtom);
  const saveExit = useSetAtom(saveAndExitAtom);
  const voiceEnabled = useAtomValue(voiceEnabledAtom);
  const hydrateVoice = useSetAtom(hydrateVoiceAtom);
  const toggleVoice = useSetAtom(toggleVoiceAtom);
  const msg = useMessages();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lobbyEntered, setLobbyEntered] = useState(false);
  const [setupDraft, setSetupDraft] = useState<SetupDraft>(() => defaultDraft());
  const lobby = status === "idle" || status === "error";
  const playing = status === "ready" || status === "running" || status === "interrupted";
  const screen = lobby ? "lobby" : status === "interrupted" ? "running" : status;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [screen]);

  useEffect(() => { hydrateVoice(); }, [hydrateVoice]);

  useEffect(() => {
    const timer = window.setTimeout(() => setSidebarCollapsed(readSavedAccountSidebarCollapsed(window.localStorage)), 0);
    // This query only closes an open drawer; CSS determines responsive layout.
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktop.matches) setMenuOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => { window.clearTimeout(timer); desktop.removeEventListener("change", closeOnDesktop); };
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((current) => {
      const next = !current;
      saveAccountSidebarCollapsed(window.localStorage, next);
      return next;
    });
  }, []);

  const Sidebar = isClientAuthRequired ? AccountSidebar : LocalAccountSidebar;
  const sidebarProps = { setupDraft, onSetupDraftChange: setSetupDraft };
  let content;
  switch (status) {
    case "idle":
    case "error":
      content = <div
        className={cn(
          "grid min-w-0 w-full flex-1",
          sidebarCollapsed ? "lg:grid-cols-[4.5rem_minmax(0,1fr)]" : "lg:grid-cols-[17rem_minmax(0,1fr)]",
          !lobbyEntered && "lobby-first-visit",
        )}
        onAnimationEnd={(event) => {
          if (event.animationName === "table-arrive") setLobbyEntered(true);
        }}
      >
        <div className="hidden min-w-0 lg:block"><Sidebar {...sidebarProps} collapsed={sidebarCollapsed} onToggleCollapsed={toggleSidebarCollapsed} /></div>
        <SetupScreen draft={setupDraft} onDraftChange={setSetupDraft} />
      </div>;
      break;
    case "ready": content = spectating ? <SpectatorIntro /> : <RoleCard />; break;
    case "running":
    case "interrupted": content = spectating ? <SpectatorTable /> : <Table />; break;
    case "finished": content = <GameOverPanel />; break;
  }

  const shell = <Dialog.Root open={menuOpen && lobby} onOpenChange={setMenuOpen}>
    <AppHeader leading={lobby && <Dialog.Trigger asChild><button type="button" className="ui-button px-2.5 lg:hidden" aria-label={msg.ui.menu}><Menu className="size-5" aria-hidden /></button></Dialog.Trigger>}
      actions={playing && <>
        <button type="button" onClick={() => toggleVoice()} className="ui-button" aria-label={msg.voice.toggle} aria-pressed={voiceEnabled} title={msg.voice.toggle}>
          {voiceEnabled ? <Volume2 className="size-4 text-brass" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
          <span className="hidden md:inline">{msg.voice.toggle}</span>
        </button>
        {(status === "running" || status === "interrupted") && !spectating && <button type="button" onClick={() => reset()} className="ui-button" aria-label={msg.shell.restart}><RotateCcw className="size-4" aria-hidden /><span className="hidden sm:inline">{msg.shell.restart}</span></button>}
        <button type="button" onClick={() => void saveExit()} className="ui-button" aria-label={msg.recovery.saveExit}><LogOut className="size-4" aria-hidden /><span className="hidden sm:inline">{msg.recovery.saveExit}</span></button>
      </>} />
    {content}
    {lobby && <Dialog.Portal>
      <Dialog.Overlay className="dialog-veil fixed inset-0 z-40 bg-scrim " />
      <Dialog.Content className="lobby-drawer fixed inset-y-0 left-0 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col border-r border-ink-line ui-surface pb-[env(safe-area-inset-bottom)] ui-elevation">
        <div className="flex shrink-0 items-center justify-between border-b border-ink-line p-4">
          <Dialog.Title className="font-display text-lg">{msg.app.title}</Dialog.Title>
          <Dialog.Close asChild><button type="button" className="ui-button px-2.5" aria-label={msg.ui.closeMenu}><X className="size-5" aria-hidden /></button></Dialog.Close>
          <Dialog.Description className="sr-only">{msg.ui.menuDescription}</Dialog.Description>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto"><Sidebar {...sidebarProps} collapsed={false} onToggleCollapsed={() => setMenuOpen(false)} /></div>
      </Dialog.Content>
    </Dialog.Portal>}
  </Dialog.Root>;
  return lobby && session ? <ReviewHistoryProvider key={session.user.id} drawerOpen={menuOpen}>{shell}</ReviewHistoryProvider> : shell;
}

/** 圆桌和回合操作区共享组队与刺杀草稿。 */
function Table() {
  return (
    <TeamDraftProvider>
      <AssassinationDraftProvider>
        <InGameLayout
          table={<SeatTable />}
          missions={<MissionTrack />}
          conversation={<SpeechFeed />}
          controls={
            <>
              <ActionPanel />
              <AiCallError />
            </>
          }
          history={<VoteMatrix />}
        />
      </AssassinationDraftProvider>
    </TeamDraftProvider>
  );
}
