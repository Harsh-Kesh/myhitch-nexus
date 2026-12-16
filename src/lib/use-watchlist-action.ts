"use client";

import * as React from "react";
import { useToast } from "@/components/ui/toast";
import { useCurrentUser, useToggleWatchlist, useWatchlist } from "@/lib/mock-api/hooks";

/**
 * The watchlist toggle behind every bookmark button, with the feedback a viewer
 * needs: a guest is told to sign in, and a failed save says so.
 */
export function useWatchlistAction() {
  const { data: user } = useCurrentUser();
  const { data: watchlist } = useWatchlist();
  const { mutate } = useToggleWatchlist();
  const { toast } = useToast();

  const ids = React.useMemo(() => (watchlist ?? []).map((item) => item.id), [watchlist]);
  const toggle = React.useCallback(
    (videoId: string) => {
      if (!user) {
        toast({
          title: "Sign in required",
          description: "Sign in to save titles to your watchlist.",
          tone: "info",
        });
        return;
      }
      mutate(videoId, {
        onError: (error) =>
          toast({
            title: "Couldn't update your watchlist",
            description: error instanceof Error ? error.message : undefined,
            tone: "error",
          }),
      });
    },
    [user, mutate, toast],
  );

  return { ids, toggle };
}
