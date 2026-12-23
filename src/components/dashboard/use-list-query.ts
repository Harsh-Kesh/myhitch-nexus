"use client";

import { useSearchParams } from "next/navigation";
import * as React from "react";

/** A list page's search text. The top bar's search opens a list already narrowed with `?q=`. */
export function useListQuery() {
  const asked = useSearchParams().get("q") ?? "";
  const [query, setQuery] = React.useState(asked);
  React.useEffect(() => setQuery(asked), [asked]);
  return [query, setQuery] as const;
}
