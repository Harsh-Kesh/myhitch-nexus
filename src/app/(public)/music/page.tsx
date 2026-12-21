"use client";

import { BrowseView } from "@/components/discovery/browse-view";

export default function MusicPage() {
  return (
    <BrowseView
      title="Music"
      description="Tracks, EPs, albums and live performances from independent and signed artists. Free with ads, or ad-free with Nexus Premium."
      lockedContentTypes={["music"]}
      layout="album"
    />
  );
}
