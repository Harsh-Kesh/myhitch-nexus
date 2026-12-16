"use client";

import * as React from "react";
import { assetPath } from "@/lib/utils";

export function AuthBackdrop() {
  const [imgSrc, setImgSrc] = React.useState<string>(() =>
    assetPath("/images/brand/auth-backdrop.webp"),
  );
  const [loaded, setLoaded] = React.useState(false);
  const [errorCount, setErrorCount] = React.useState(0);

  React.useEffect(() => {
    // Client-side guarantee: check if running under subpath
    const resolved = assetPath("/images/brand/auth-backdrop.webp");
    setImgSrc(resolved);
  }, []);

  const handleError = () => {
    if (errorCount === 0) {
      // Fallback 1: explicitly prepend repo base path
      setErrorCount(1);
      setImgSrc("/myhitch-nexus/images/brand/auth-backdrop.webp");
    } else if (errorCount === 1) {
      // Fallback 2: relative path
      setErrorCount(2);
      setImgSrc("./images/brand/auth-backdrop.webp");
    }
  };

  return (
    <>
      {/* Visual background ground */}
      <div className="absolute inset-0 bg-surface-2" />

      {/* Backdrop image */}
      <img
        src={imgSrc}
        alt="MYHitch Nexus Backdrop"
        aria-hidden
        onLoad={() => setLoaded(true)}
        onError={handleError}
        className={`absolute inset-0 size-full object-cover object-center contrast-125 grayscale transition-opacity duration-700 ${
          loaded ? "opacity-100" : "opacity-90"
        }`}
      />
      {/* The photograph is red; this re-lights it navy to cyan. */}
      <div aria-hidden className="absolute inset-0 bg-[#22A9D2] mix-blend-color" />
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-tr from-[#07133D] via-[#07133D]/60 to-transparent"
      />
    </>
  );
}
