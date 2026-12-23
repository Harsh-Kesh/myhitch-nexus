"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** Keeps a highlight behind whichever child carries data-active, sliding between them. */
export function useSlidingThumb<T extends HTMLElement>(key: unknown) {
  const ref = React.useRef<T>(null);
  const [box, setBox] = React.useState<{ left: number; width: number } | null>(null);

  const measure = React.useCallback(() => {
    const active = ref.current?.querySelector<HTMLElement>("[data-active]");
    setBox(active?.offsetWidth ? { left: active.offsetLeft, width: active.offsetWidth } : null);
  }, []);

  // The first look comes from the observer, once the browser has laid the page out anyway.
  // Later ones follow a choice and must be in time for the slide.
  const seen = React.useRef(false);
  React.useLayoutEffect(() => {
    if (seen.current || !("ResizeObserver" in window)) measure();
    seen.current = true;
  }, [measure, key]);
  React.useEffect(() => {
    const element = ref.current;
    if (!element || !("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure]);

  return { ref, box };
}

export interface ChoiceItem<T extends string> {
  value: T;
  label: string;
}

/** One of a few: the filled pill slides to what was picked. */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
}: {
  items: ReadonlyArray<ChoiceItem<T>>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const { ref, box } = useSlidingThumb<HTMLDivElement>(value);
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className={cn(
        "relative inline-flex rounded-full border border-border-strong/60 bg-surface/70 p-1",
        className,
      )}
    >
      {box ? (
        <span
          aria-hidden
          className="absolute inset-y-1 rounded-full bg-accent transition-[left,width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={box}
        />
      ) : null}
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={active}
            data-active={active ? "" : undefined}
            onClick={() => onChange(item.value)}
            className={cn(
              "relative h-9 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors duration-300",
              active ? "text-accent-fg" : "text-fg-muted hover:text-fg",
              active && !box && "bg-accent",
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/** A single filter pill. */
export function Chip({
  active,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "h-9 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-[color,background-color,border-color,transform,box-shadow] duration-300 hover:-translate-y-0.5 active:translate-y-0",
        active
          ? "border-accent bg-accent font-semibold text-accent-fg shadow-[0_10px_28px_-10px_rgb(var(--nx-accent)/0.8)]"
          : "border-border-strong/60 bg-surface/50 text-fg-muted hover:border-accent hover:text-fg",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
