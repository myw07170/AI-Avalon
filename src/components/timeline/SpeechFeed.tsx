"use client";

/** 发言与语音按玩家推进的顺序展示。 */
import { useEffect, useRef } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { SkipForward } from "lucide-react";
import { useMessages } from "@/i18n/useMessages";
import { activeSpeechAtom, advanceSpeechAtom, nextSpeechAtom, pausedAtom, skipSpeechAtom, viewAtom, voiceUnavailableAtom } from "@/store/game";
import { GroupDivider, SpeechBubble, VoteCard } from "./TimelineItems";
import { describeTimeline } from "./speech-feed-model";

export function SpeechFeed() {
  const view = useAtomValue(viewAtom);
  const active = useAtomValue(activeSpeechAtom);
  const next = useAtomValue(nextSpeechAtom);
  const paused = useAtomValue(pausedAtom);
  const unavailable = useAtomValue(voiceUnavailableAtom);
  const skip = useSetAtom(skipSpeechAtom);
  const advance = useSetAtom(advanceSpeechAtom);
  const msg = useMessages();
  const boxRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  const items = view ? describeTimeline(view, msg) : [];
  const lastSeq = view?.speeches.at(-1)?.seq;
  const voiceStatus = active
    ? msg.voice[paused ? "paused" : active.status]
    : unavailable ? msg.voice.unavailable : null;

  // 直接改容器的 scrollTop，不用 scrollIntoView——后者会把整页也带着跳。
  useEffect(() => {
    const box = boxRef.current;
    if (box && following.current) box.scrollTop = box.scrollHeight;
  }, [lastSeq, items.length]);

  if (!view) return null;

  return (
    <section className="w-full lg:flex lg:h-full lg:min-h-0 lg:flex-col">
      <header className="mb-2.5 flex min-h-11 flex-wrap items-center gap-x-3 lg:mb-0 lg:shrink-0 lg:border-b lg:border-ink-line lg:px-5 lg:py-1">
        <h2 className="font-display text-base font-medium text-vellum">
          {msg.feed.title}
        </h2>
        <span role="status" className="ml-auto text-xs text-muted">{voiceStatus}</span>
        {active && <button type="button" className="ui-button px-2.5 text-xs" onClick={() => skip()}>
          <SkipForward className="size-4" aria-hidden />
          {msg.voice.skip}
        </button>}
        {next && <button type="button" className="ui-button ui-button-primary px-2.5 text-xs" disabled={!next.enabled} onClick={(event) => {
          if (event.detail <= 1) void advance(next.seq);
        }}>
          {msg.feed.nextSpeech}
        </button>}
      </header>

      <div
        ref={boxRef}
        role="region"
        aria-label={msg.feed.title}
        tabIndex={0}
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          following.current = scrollHeight - scrollTop - clientHeight <= 32;
        }}
        className={
          "max-h-[45dvh] overflow-y-auto rounded-lg border border-ink-line bg-ink-raised px-4 py-3 " +
          "lg:min-h-0 lg:max-h-none lg:flex-1 lg:rounded-none lg:border-0 lg:bg-ink-raised lg:px-5 lg:py-5"
        }
      >
        {items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">{msg.feed.empty}</p>
        ) : (
          <ol className="space-y-4">
            {items.map((item) => (
              <li key={item.key}>
                {item.groupLabel && <GroupDivider label={item.groupLabel} />}
                {item.type === "speech" ? (
                  <SpeechBubble entry={item.entry} />
                ) : (
                  <VoteCard tally={item.tally} />
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
