"use client";

import * as React from "react";

/**
 * Pointer handlers for `.nx-tilt`: the surface leans towards the cursor and the
 * light follows it. Writes CSS variables straight to the element, so moving the
 * mouse never re-renders anything.
 */
export function useTilt(strength = 9) {
  const onPointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType !== "mouse") return;
      const surface = event.currentTarget.querySelector<HTMLElement>(".nx-tilt");
      if (!surface) return;
      const box = surface.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
      const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
      surface.dataset.tilting = "";
      surface.style.setProperty("--ry", `${((x - 0.5) * strength * 1.4).toFixed(2)}deg`);
      surface.style.setProperty("--rx", `${((0.5 - y) * strength).toFixed(2)}deg`);
      surface.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
      surface.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    },
    [strength],
  );

  const onPointerLeave = React.useCallback((event: React.PointerEvent<HTMLElement>) => {
    const surface = event.currentTarget.querySelector<HTMLElement>(".nx-tilt");
    if (!surface) return;
    delete surface.dataset.tilting;
    surface.style.removeProperty("--rx");
    surface.style.removeProperty("--ry");
  }, []);

  return { onPointerMove, onPointerLeave };
}
