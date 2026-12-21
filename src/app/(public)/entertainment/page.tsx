"use client";

import { BrowseView } from "@/components/discovery/browse-view";

export default function EntertainmentPage() {
  return (
    <BrowseView
      title="Entertainment"
      description="Series, music sessions and recorded performances."
      lockedContentTypes={["entertainment"]}
      layout="poster"
    />
  );
}
