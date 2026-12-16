"use client";

import { IconCircleCheckFilled } from "@tabler/icons-react";
import * as React from "react";
import { assetPath, cn, initials } from "@/lib/utils";

const SIZES = {
  xs: "size-6 text-2xs",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-base",
  xl: "size-20 text-xl",
  "2xl": "size-28 text-3xl",
} as const;

export interface AvatarProps {
  name: string;
  gradient?: [string, string];
  src?: string;
  size?: keyof typeof SIZES;
  verified?: boolean;
  square?: boolean;
  className?: string;
}

/** Every avatar colour, pulled into the brand's navy-to-blue range. */
export const avatarBackground = (gradient: readonly string[]) =>
  `linear-gradient(150deg, color-mix(in srgb, ${gradient[0]} 40%, #0b2a52), #07133d)`;

/**
 * Renders avatar image if available, falling back to a deterministic gradient + initials.
 */
export function Avatar({
  name,
  gradient = ["#33373F", "#0D0E11"],
  src,
  size = "md",
  verified,
  square,
  className,
}: AvatarProps) {
  // A caller that sizes the frame itself wants the picture to fill it.
  const fills = className?.includes("size-full");
  const shape = fills ? "size-full rounded-[inherit]" : cn(SIZES[size], square ? "rounded" : "rounded-full");
  const [imageError, setImageError] = React.useState(false);
  // The generated initials in /images/avatars are drawn below instead, in brand tones.
  const hasValidImage =
    Boolean(src) && !/^\/images\/avatars\/[^/]+\.svg$/.test(src!) && !imageError;

  return (
    // The wrapper itself needs the same border-radius as the avatar it holds —
    // callers pass ring/margin utilities (e.g. `ring-4 ring-surface`) via
    // `className` onto this span, and without a matching radius here that ring
    // painted as a square halo behind the circular avatar (looked like a shield
    // plate behind the profile icon).
    <span
      className={cn("relative inline-flex shrink-0", square ? "rounded" : "rounded-full", className)}
    >
      {hasValidImage ? (
        <img
          src={assetPath(src!)}
          alt={name}
          onError={() => setImageError(true)}
          className={cn(
            "object-cover ring-1 ring-inset ring-white/10",
            fills && "text-3xl",
            shape,
          )}
        />
      ) : (
        <span
          aria-hidden
          className={cn(
            "inline-flex items-center justify-center font-semibold text-white/95 ring-1 ring-inset ring-white/10",
            fills && "text-3xl",
            shape,
          )}
          style={{
            backgroundImage: avatarBackground(gradient),
          }}
        >
          {initials(name)}
        </span>
      )}
      <span className="sr-only">{name}</span>
      {verified ? (
        <IconCircleCheckFilled
          aria-label="Verified"
          className={cn(
            "absolute -bottom-0.5 -right-0.5 text-accent drop-shadow",
            size === "xs" || size === "sm" ? "size-3" : "size-4",
          )}
        />
      ) : null}
    </span>
  );
}
