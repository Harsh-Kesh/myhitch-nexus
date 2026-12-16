"use client";

import * as React from "react";
import { Segmented } from "@/components/ui/choice";
import { Rail, type RailProps } from "@/components/video/rail";
import { useSearchVideos } from "@/lib/mock-api/hooks";
import type { ContentType, Video } from "@/lib/mock-api/types";

const SORTS = [
  { value: "popular", label: "Popular" },
  { value: "newest", label: "Latest" },
  { value: "az", label: "A–Z" },
  { value: "rating", label: "Rating" },
] as const;
type Sort = (typeof SORTS)[number]["value"];

const COMPARE: Record<Sort, (a: Video, b: Video) => number> = {
  popular: (a, b) => b.views - a.views,
  newest: (a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""),
  az: (a, b) => a.title.localeCompare(b.title),
  rating: (a, b) => b.ratingAverage - a.ratingAverage,
};

/** A poster rail the viewer can put in order. Starts with what the home feed sent. */
export function SortedRail({
  contentType,
  videos,
  ...rail
}: RailProps & { contentType: ContentType }) {
  const [sort, setSort] = React.useState<Sort>("popular");
  const { data } = useSearchVideos({ contentTypes: [contentType], sort: "popular", pageSize: 40 });
  const all = data?.items.length ? data.items : videos;
  const sorted = React.useMemo(() => [...all].sort(COMPARE[sort]), [all, sort]);

  return (
    <Rail
      {...rail}
      // A new order starts again from the left.
      key={sort}
      videos={sorted}
      layout="poster"
      controls={
        <div className="max-w-full overflow-x-auto [scrollbar-width:none]">
          <Segmented
            label={`Sort ${typeof rail.title === "string" ? rail.title : "titles"}`}
            items={SORTS}
            value={sort}
            onChange={setSort}
          />
        </div>
      }
    />
  );
}
