"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { GAME_REVIEWS_CHANGED_EVENT } from "@/lib/credits/events";
import type { ReviewSummary } from "@/lib/reviews";

interface ReviewHistory {
  reviews: ReviewSummary[];
  loading: boolean;
  failed: boolean;
  removeReview: (id: string) => void;
}

const HistoryContext = createContext<ReviewHistory | null>(null);

export function ReviewHistoryProvider({ children, drawerOpen }: { children: ReactNode; drawerOpen: boolean }) {
  const [reviews, setReviews] = useState<ReviewSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const retryFailed = useRef<(() => void) | null>(null);

  useEffect(() => {
    let current: AbortController | undefined;
    async function refresh() {
      retryFailed.current = null;
      current?.abort();
      const request = new AbortController();
      current = request;
      setLoading(true);
      setFailed(false);
      try {
        const response = await fetch("/api/game-sessions", { cache: "no-store", signal: request.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = await response.json();
        if (!Array.isArray(body?.reviews)) throw new Error("Invalid review list");
        if (!request.signal.aborted) setReviews(body.reviews);
      } catch (error) {
        if (!request.signal.aborted) {
          console.warn("[AccountSidebar] 历史复盘读取失败：", error);
          setReviews([]);
          setFailed(true);
          retryFailed.current = refresh;
        }
      } finally {
        if (!request.signal.aborted) setLoading(false);
      }
    }
    const timer = window.setTimeout(refresh, 0);
    window.addEventListener(GAME_REVIEWS_CHANGED_EVENT, refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(GAME_REVIEWS_CHANGED_EVENT, refresh);
      current?.abort();
      retryFailed.current = null;
    };
  }, []);

  useEffect(() => {
    if (drawerOpen) retryFailed.current?.();
  }, [drawerOpen]);

  function removeReview(id: string) {
    setReviews(list => list.filter(review => review.id !== id));
    window.dispatchEvent(new Event(GAME_REVIEWS_CHANGED_EVENT));
  }

  return <HistoryContext.Provider value={{ reviews, loading, failed, removeReview }}>{children}</HistoryContext.Provider>;
}

export function useReviewHistory() {
  const history = useContext(HistoryContext);
  if (!history) throw new Error("AccountSidebar requires ReviewHistoryProvider");
  return history;
}
