"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useOptionalAuthSession } from "@/components/account/AuthGate";
import { ReviewHistory } from "@/components/review/ReviewHistory";
import { useMessages } from "@/i18n/useMessages";

export default function ReviewsPage() {
  const session = useOptionalAuthSession();
  const { history } = useMessages();
  return (
    <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-5 sm:px-8 sm:py-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 sm:mb-7">
        <h1 className="font-display text-3xl tracking-[var(--track-2)] sm:text-4xl">{history.title}</h1>
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-sm text-muted hover:text-vellum">
          <ArrowLeft className="size-4" aria-hidden />{history.backHome}
        </Link>
      </div>
      {session
        ? <ReviewHistory key={session.user.id} />
        : <p className="ui-panel px-5 py-12 text-center text-sm leading-relaxed text-muted">{history.localModeEmpty}</p>}
    </main>
  );
}
