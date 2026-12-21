import type { AgeRating } from "@/lib/mock-api/types";

// Ratings are stored as U / PG / 12 / 15 / 18: uploads, parental controls, the database
// and the MYHitch apps all use those values. Viewers in Australia see the Australian
// classification that sits at the same step, so only the label changes, never the value.
const AUSTRALIAN: Record<AgeRating, string> = {
  U: "G",
  PG: "PG",
  "12": "M",
  "15": "MA15+",
  "18": "R18+",
};

/** The Australian classification shown for a stored age rating. */
export function ageRatingLabel(rating: AgeRating | string | null | undefined): string {
  if (!rating) return "";
  return AUSTRALIAN[rating as AgeRating] ?? rating;
}
