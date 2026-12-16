import { assetPath, cn } from "@/lib/utils";

/** `onDark` forces the white lettering for use over artwork in either theme. */
export function NexusMark({ className, onDark }: { className?: string; onDark?: boolean }) {
  if (onDark) {
    return (
      <img
        src={assetPath("/images/brand/logo-dark.png")}
        alt="MYHitch Nexus Logo"
        className={cn("shrink-0 object-contain", className)}
      />
    );
  }
  return (
    <>
      <img
        src={assetPath("/images/brand/logo.png")}
        alt="MYHitch Nexus Logo"
        className={cn("shrink-0 object-contain dark:hidden", className)}
      />
      <img
        src={assetPath("/images/brand/logo-dark.png")}
        alt="MYHitch Nexus Logo"
        className={cn("hidden shrink-0 object-contain dark:block", className)}
      />
    </>
  );
}
