"use client";

import { useEffect, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { LogOut, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { LocaleGate } from "@/i18n/LocaleGate";
import { useMessages } from "@/i18n/useMessages";
import { hydrateVoiceAtom, isSpectatingAtom, restartGameAtom, runStatusAtom, saveAndExitAtom, toggleVoiceAtom, voiceEnabledAtom } from "@/store/game";
import { AiCallError } from "@/components/actions/AiCallError";
import { ActionPanel } from "@/components/actions/ActionPanel";
import { EarlyAssassinationDialog } from "@/components/actions/EarlyAssassinationDialog";
import { cn } from "@/lib/utils";
import { AppHeader } from "./AppHeader";
import { GameOverPanel } from "@/components/review/GameOverPanel";
import { InGameLayout } from "@/components/table/InGameLayout";
import { MissionTrack } from "@/components/table/MissionTrack";
import { RoleCard } from "@/components/table/RoleCard";
import { RoleCardDialog } from "@/components/table/RoleCardDialog";
import { SeatTable } from "@/components/table/SeatTable";
import { SpeechFeed } from "@/components/timeline/SpeechFeed";
import { SetupScreen } from "@/components/setup/SetupScreen";
import { SpectatorIntro } from "@/components/spectator/SpectatorIntro";
import { SpectatorTable } from "@/components/spectator/SpectatorTable";
import { TeamDraftProvider } from "@/components/actions/TeamDraftContext";
import { AssassinationDraftProvider } from "@/components/actions/AssassinationDraftContext";
import { VoteMatrix } from "@/components/timeline/VoteMatrix";
import { AuthGate } from "@/components/account/AuthGate";
import { RecoveryBoundary } from "./RecoveryBoundary";
import { AccountButton } from "@/components/account/AccountButton";
import { defaultDraft, type SetupDraft } from "@/components/setup/setup-model";

export function GameShell() {
  return <><LocaleGate /><AuthGate><RecoveryBoundary><Screen /></RecoveryBoundary></AuthGate></>;
}

function Screen() {
  const status = useAtomValue(runStatusAtom);
  const spectating = useAtomValue(isSpectatingAtom);
  const reset = useSetAtom(restartGameAtom);
  const saveExit = useSetAtom(saveAndExitAtom);
  const voiceEnabled = useAtomValue(voiceEnabledAtom);
  const hydrateVoice = useSetAtom(hydrateVoiceAtom);
  const toggleVoice = useSetAtom(toggleVoiceAtom);
  const msg = useMessages();
  const [lobbyEntered, setLobbyEntered] = useState(false);
  const [setupDraft, setSetupDraft] = useState<SetupDraft>(() => defaultDraft());
  const lobby = status === "idle" || status === "error";
  const playing = status === "ready" || status === "running" || status === "interrupted";
  const seatedInGame = (status === "running" || status === "interrupted") && !spectating;
  const screen = lobby ? "lobby" : status === "interrupted" ? "running" : status;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [screen]);

  useEffect(() => { hydrateVoice(); }, [hydrateVoice]);

  let content;
  switch (status) {
    case "idle":
    case "error":
      content = <div
        className={cn("flex min-w-0 w-full flex-1", !lobbyEntered && "lobby-first-visit")}
        onAnimationEnd={(event) => {
          if (event.animationName === "table-arrive") setLobbyEntered(true);
        }}
      >
        <SetupScreen draft={setupDraft} onDraftChange={setSetupDraft} />
      </div>;
      break;
    case "ready": content = spectating ? <SpectatorIntro /> : <RoleCard />; break;
    case "running":
    case "interrupted": content = spectating ? <SpectatorTable /> : <Table />; break;
    case "finished": content = <GameOverPanel />; break;
  }

  return <>
    <AppHeader account={<AccountButton />} playing={playing}
      actions={playing && <>
        {seatedInGame && <EarlyAssassinationDialog />}
        {seatedInGame && <RoleCardDialog />}
        <button type="button" onClick={() => toggleVoice()} className="ui-button" aria-label={msg.voice.toggle} aria-pressed={voiceEnabled} title={msg.voice.toggle}>
          {voiceEnabled ? <Volume2 className="size-4 text-brass" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
          <span className="hidden xl:inline">{msg.voice.toggle}</span>
        </button>
        {seatedInGame && <button type="button" onClick={() => reset()} className="ui-button" aria-label={msg.shell.restart}><RotateCcw className="size-4" aria-hidden /><span className="hidden xl:inline">{msg.shell.restart}</span></button>}
        <button type="button" onClick={() => void saveExit()} className="ui-button" aria-label={msg.recovery.saveExit}><LogOut className="size-4" aria-hidden /><span className="hidden xl:inline">{msg.recovery.saveExit}</span></button>
      </>} />
    {content}
  </>;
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
