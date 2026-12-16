"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Lifts its content into place the first time it scrolls into view. Children
 * marked `.nx-reveal-item` arrive one after another by their `--i`.
 *
 * Nothing is hidden until the browser has confirmed the block is still below the
 * fold, so a page without JavaScript, a print or a crawler sees all of it.
 */
export function Reveal({
  children,
  className,
  as: Tag = "div",
  ...props
}: React.HTMLAttributes<HTMLElement> & { as?: "div" | "section" }) {
  const ref = React.useRef<HTMLElement>(null);
  const [state, setState] = React.useState<"idle" | "wait" | "show" | "done">("idle");

  React.useEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (element.getBoundingClientRect().top < window.innerHeight * 0.92) return;

    setState("wait");
    let timer = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        setState("show");
        // Once everything has landed, hovering must not inherit the stagger.
        timer = window.setTimeout(() => setState("done"), 1500);
      },
      // Anything already scrolled past counts as seen.
      { rootMargin: "100000px 0px -8% 0px" },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <Tag
      ref={ref as React.RefObject<HTMLDivElement>}
      data-reveal={state}
      className={cn("nx-reveal", className)}
      {...props}
    >
      {children}
    </Tag>
  );
}
