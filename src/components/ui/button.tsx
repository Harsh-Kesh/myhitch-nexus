"use client";

import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import * as React from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "nx-btn inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-[background-color,border-color,color,transform,opacity,box-shadow] duration-200 disabled:pointer-events-none disabled:opacity-45 active:scale-[0.97] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-accent text-accent-fg hover:bg-accent-hover active:bg-accent-press",
        secondary:
          "bg-surface-3/80 text-fg hover:bg-surface-3 border border-border-strong/70 hover:border-border-strong",
        outline:
          "border border-border-strong text-fg hover:border-accent hover:text-accent",
        ghost: "text-fg-muted hover:bg-surface-2 hover:text-fg",
        danger: "bg-danger text-fg-inverse hover:bg-danger/85",
        live: "bg-live text-fg-inverse hover:bg-live/85",
        link: "text-accent underline-offset-4 hover:underline p-0 h-auto",
        // Sits over video/poster artwork — needs its own contrast floor.
        overlay:
          "bg-white/[0.12] text-white backdrop-blur-md hover:bg-white/20 border border-white/20",
      },
      size: {
        xs: "h-7 px-2.5 text-xs [&_svg]:size-3.5",
        sm: "h-8 px-3 text-sm [&_svg]:size-4",
        md: "h-10 px-5 text-sm [&_svg]:size-[18px]",
        lg: "h-12 px-7 text-base [&_svg]:size-5",
        icon: "size-10 [&_svg]:size-5",
        "icon-sm": "size-8 [&_svg]:size-[18px]",
        "icon-lg": "size-12 [&_svg]:size-[22px]",
      },
      block: { true: "w-full", false: "" },
    },
    defaultVariants: { variant: "secondary", size: "md", block: false },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  href?: string;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { className, variant, size, block, href, loading, children, disabled, ...props },
    ref,
  ) {
    const classes = cn(buttonVariants({ variant, size, block }), className);
    const content = (
      <>
        {loading ? (
          <span
            aria-hidden
            className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        ) : null}
        {children}
      </>
    );

    const look = { "data-variant": variant ?? "secondary", "data-size": size ?? "md" };

    if (href && !disabled) {
      return (
        <Link href={href} className={classes} {...look}>
          {content}
        </Link>
      );
    }

    return (
      <button
        ref={ref}
        className={classes}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...look}
        {...props}
      >
        {content}
      </button>
    );
  },
);

export { buttonVariants };
