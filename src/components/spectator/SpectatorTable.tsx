"use client";

/**
 * 观战中的一屏。与落座局的 Table 同一套零件（MissionTrack / SeatTable / SpeechFeed），
 * 换掉的只有两处：没有 ActionPanel（没有你的回合），多了节奏条、身份牌堆和心证面板。
 *
 * 【为什么不复用 GameShell 里的 Table 再加几个 if】两种形态仍各自组合内容，避免
 * 在同一段 JSX 里堆观战条件；只复用没有游戏语义的 InGameLayout 空间骨架。
 */
import { useSetAtom } from "jotai";
import { useMessages } from "@/i18n/useMessages";
import { restartGameAtom } from "@/store/game";
import { AiCallError } from "@/components/actions/AiCallError";
import { IdentityDeck } from "./IdentityDeck";
import { InGameLayout } from "@/components/table/InGameLayout";
import { MindPanel } from "./MindPanel";
import { MissionTrack } from "@/components/table/MissionTrack";
import { SeatTable } from "@/components/table/SeatTable";
import { SpectatorBar } from "./SpectatorBar";
import { SpeechFeed } from "@/components/timeline/SpeechFeed";
import { VoteMatrix } from "@/components/timeline/VoteMatrix";

export function SpectatorTable() {
  const reset = useSetAtom(restartGameAtom);
  const msg = useMessages();

  return (
    <InGameLayout
      table={<SeatTable />}
      toolbar={<SpectatorBar />}
      missions={<MissionTrack />}
      conversation={<SpeechFeed />}
      controls={<AiCallError />}
      history={
        <>
          <IdentityDeck />
          <VoteMatrix />
          <MindPanel />

          <button
            type="button"
            onClick={() => reset()}
            className="ui-button"
          >
            {msg.spectator.exit}
          </button>
        </>
      }
    />
  );
}
