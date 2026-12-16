"use client";

import { IconDeviceTv, IconUsers } from "@tabler/icons-react";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Poster } from "@/components/video/poster";
import { CHANNEL_KIND_LABELS } from "@/lib/mock-api/data/channels";
import type { Channel } from "@/lib/mock-api/types";
import { compactNumber, cn } from "@/lib/utils";

export function ChannelCard({ channel, className }: { channel: Channel; className?: string }) {
  return (
    <article className={cn("group", className)}>
      <Link
        href={`/channel/${channel.id}`}
        className="block overflow-hidden rounded-xl border border-border bg-surface transition-[transform,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-2 hover:border-accent hover:shadow-[0_28px_50px_-22px_rgb(var(--nx-accent)/0.65)]"
      >
        <Poster
          src={channel.bannerUrl}
          alt={channel.name}
          gradient={channel.bannerGradient}
          seed={`${channel.id}-banner`}
          ratio="none"
          contentType="creator"
          imgClassName="group-hover:scale-110"
          className="h-28 w-full"
        />
        <div className="px-4 pb-4">
          <Avatar
            name={channel.name}
            gradient={channel.avatarGradient}
            src={channel.avatarUrl}
            verified={channel.verified}
            size="lg"
            className="-mt-6 ring-4 ring-surface transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-110"
          />
          <h3 className="nx-clamp-1 mt-2.5 text-base font-semibold text-fg transition-colors group-hover:text-accent">
            {channel.name}
          </h3>
          <p className="nx-clamp-2 mt-0.5 min-h-[2.5em] text-sm leading-snug text-fg-muted">
            {channel.tagline}
          </p>
          <div className="mt-2.5 flex items-center justify-between border-t border-border/50 pt-2">
            <Badge tone="outline" size="sm">
              {CHANNEL_KIND_LABELS[channel.kind]}
            </Badge>
            <div className="flex items-center gap-2.5 text-xs text-fg-subtle">
              <span className="inline-flex items-center gap-1 nx-tnum">
                <IconUsers className="size-3" />
                {compactNumber(channel.followers)}
              </span>
              <span className="inline-flex items-center gap-1 nx-tnum">
                <IconDeviceTv className="size-3" />
                {compactNumber(channel.videoCount)}
              </span>
            </div>
          </div>
        </div>
      </Link>
    </article>
  );
}
