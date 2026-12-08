import { cn } from "@/lib/utils";
import { useMessages } from "@/i18n/useMessages";
import { RoleArtwork } from "./RoleArtwork";
import type { RoleBrief } from "./role-card-model";

/** 开局盖牌时仅保留空白牌面，翻开前不渲染身份信息。 */
export function RoleCardFace({ brief }: { brief: RoleBrief | null }) {
  const { strike } = useMessages();
  const isEvil = brief?.team === "EVIL";

  return (
    <div
      className={cn(
        "flex size-full flex-col overflow-hidden rounded-xl border-2 bg-ink-raised text-center",
        !brief ? "border-ink-line" : isEvil ? "border-mordred-line" : "border-loyal-line",
      )}
    >
      {brief && (
        <>
          <RoleArtwork role={brief.role} className="min-h-0 flex-1" />
          <div className="flex shrink-0 flex-col items-center gap-2 border-t border-ink-line bg-ink-raised px-5 py-4">
            <p className={cn("whitespace-nowrap font-display text-xs tracking-[var(--track-3)]", isEvil ? "text-mordred" : "text-loyal")}>
              <span className="-mr-[var(--track-3)]">{brief.teamLabel}</span>
            </p>
            <h2 className="-mr-[var(--track-1)] font-display text-3xl tracking-[var(--track-1)]">
              {brief.label}
            </h2>
            <p className="text-sm leading-relaxed text-muted">{brief.role === "ASSASSIN" ? strike.humanAbility : brief.ability}</p>
          </div>
        </>
      )}
    </div>
  );
}
