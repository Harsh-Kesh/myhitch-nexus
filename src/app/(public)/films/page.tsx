"use client";

import { BrowseView } from "@/components/discovery/browse-view";

export default function FilmsPage() {
  return (
    <BrowseView
      title="Films"
      description="Rent, buy or stream features, shorts and restored classics from independent studios and distributors. Some titles are included with Nexus Premium."
      lockedContentTypes={["film"]}
      layout="poster"
    />
  );
}
