// What a viewer is told before a title starts. Australian classification rules: MA15+ is
// legally restricted (under 15s need a parent or adult guardian) and R18+ is for adults only
// (the server also refuses R18+ until the viewer has confirmed they are 18 or over, see
// playbackAuthorization.ts). Content labels a creator chose add their own advice, and some
// of them are reason enough on their own to warn before playing.
import { ageRatingLabel } from "@/lib/age-rating";

/** Labels that warn before playing, with the advice shown for each. */
const ADVICE: Record<string, string> = {
  "strong-language": "Strong language",
  "graphic-content": "Graphic content",
  "medical-procedure": "Medical procedures",
  "gambling": "Gambling",
  "flashing-imagery": "Flashing lights that may affect people with photosensitive epilepsy",
};

export interface ViewerWarning {
  /** The Australian classification, e.g. MA15+. */
  label: string;
  title: string;
  /** What the classification means, or null for an unrestricted one. */
  restriction: string | null;
  advice: string[];
  adultsOnly: boolean;
}

/** The warning for a title, or null when it can start straight away. */
export function viewerWarning(ageRating: string | null | undefined, contentLabels: readonly string[] = []): ViewerWarning | null {
  const advice = contentLabels.map((label) => ADVICE[label]).filter((text): text is string => Boolean(text));
  const label = ageRatingLabel(ageRating ?? "U");
  if (ageRating === "18") {
    return { label, title: "Adults only", restriction: "Restricted to people 18 and over.", advice, adultsOnly: true };
  }
  if (ageRating === "15") {
    return {
      label,
      title: "Mature content",
      restriction: "Not suitable for people under 15. Under 15s must watch with a parent or adult guardian.",
      advice,
      adultsOnly: false,
    };
  }
  if (advice.length) return { label, title: "Before you watch", restriction: null, advice, adultsOnly: false };
  return null;
}

const SEEN = "nexus-warning-seen";

/** Whether the viewer already chose to continue past this title's warning in this tab. */
export function warningSeen(videoId: string): boolean {
  try {
    return (JSON.parse(window.sessionStorage.getItem(SEEN) ?? "[]") as string[]).includes(videoId);
  } catch {
    return false;
  }
}

export function markWarningSeen(videoId: string): void {
  try {
    const seen = JSON.parse(window.sessionStorage.getItem(SEEN) ?? "[]") as string[];
    if (!seen.includes(videoId)) window.sessionStorage.setItem(SEEN, JSON.stringify([...seen, videoId].slice(-200)));
  } catch {
    // Private mode without storage: the warning simply shows again next time.
  }
}
