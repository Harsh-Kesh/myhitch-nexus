"use client";

import {
  IconAdjustmentsHorizontal,
  IconMoodEmpty,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import * as React from "react";
import {
  ListenActions,
  SleeveFan,
  TrackGrid,
} from "@/components/music/track-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, RailSkeleton } from "@/components/ui/empty-state";
import { Chip, Segmented } from "@/components/ui/choice";
import { Field, Input } from "@/components/ui/field";
import { BrowseBanner } from "./browse-banner";
import { ageRatingLabel } from "@/lib/age-rating";
import { VideoGrid } from "@/components/video/rail";
import { CONTENT_TYPE_LABELS } from "@/lib/mock-api/data/categories";
import { useCategories, useSearchVideos } from "@/lib/mock-api/hooks";
import type {
  AccessModel,
  AgeRating,
  ContentType,
  SearchFilters,
} from "@/lib/mock-api/types";
import { useWatchlistAction } from "@/lib/use-watchlist-action";
import { cn, formatNumber } from "@/lib/utils";

const ACCESS_LABELS: Record<AccessModel, string> = {
  free: "Free",
  "ad-supported": "Free with ads",
  rent: "Rent",
  buy: "Buy",
  subscription: "Nexus Premium",
  ppv: "Pay-per-view",
  membership: "Channel membership",
};

// Only the access models the current pricing model actually offers (2026-09-20) — rent/
// buy/ppv/membership are retired, but AccessModel and ACCESS_LABELS above keep every
// historical value so old catalogue rows still render a real label instead of "undefined".
// Each price option filters by one or more access models: "Rent or buy" covers both.
const PRICE_OPTIONS: Array<{ label: string; models: AccessModel[] }> = [
  { label: ACCESS_LABELS.free, models: ["free"] },
  { label: ACCESS_LABELS["ad-supported"], models: ["ad-supported"] },
  { label: ACCESS_LABELS.subscription, models: ["subscription"] },
  { label: "Rent or buy", models: ["rent", "buy"] },
];

const AGE_RATINGS: AgeRating[] = ["U", "PG", "12", "15", "18"];

const DURATION_BANDS = [
  { id: "any", label: "Any length", min: undefined, max: undefined },
  { id: "short", label: "Under 5 min", min: undefined, max: 300 },
  { id: "medium", label: "5–20 min", min: 300, max: 1_200 },
  { id: "long", label: "20–60 min", min: 1_200, max: 3_600 },
  { id: "feature", label: "Over 1 hour", min: 3_600, max: undefined },
];

const SORTS: Array<{
  value: NonNullable<SearchFilters["sort"]>;
  label: string;
}> = [
  { value: "relevance", label: "Relevance" },
  { value: "popular", label: "Popular" },
  { value: "newest", label: "Latest" },
  { value: "rating", label: "Rating" },
  { value: "duration", label: "Longest" },
];

export interface BrowseViewProps {
  title: string;
  description?: string;
  /** Locks a facet — used by the vertical pages (/films, /news, …). */
  lockedContentTypes?: ContentType[];
  lockedCategoryId?: string;
  initialQuery?: string;
  showQueryField?: boolean;
  /** "album": square sleeves that play in the music player. */
  layout?: "wide" | "poster" | "album";
  /** Sits above the title: the way back up. */
  back?: React.ReactNode;
}

export function BrowseView({
  title,
  description,
  lockedContentTypes,
  lockedCategoryId,
  initialQuery = "",
  showQueryField,
  layout = "wide",
  back,
}: BrowseViewProps) {
  const [query, setQuery] = React.useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = React.useState(initialQuery);
  const [contentTypes, setContentTypes] = React.useState<ContentType[]>([]);
  const [categoryIds, setCategoryIds] = React.useState<string[]>(
    lockedCategoryId ? [lockedCategoryId] : [],
  );
  const [accessModels, setAccessModels] = React.useState<AccessModel[]>([]);
  const [ageRatings, setAgeRatings] = React.useState<AgeRating[]>([]);
  const [languages, setLanguages] = React.useState<string[]>([]);
  const [countries, setCountries] = React.useState<string[]>([]);
  const [duration, setDuration] = React.useState("any");
  const [yearFrom, setYearFrom] = React.useState("");
  const [yearTo, setYearTo] = React.useState("");
  const [hasSubtitles, setHasSubtitles] = React.useState(false);
  const [freeOnly, setFreeOnly] = React.useState(false);
  const [sort, setSort] = React.useState<NonNullable<SearchFilters["sort"]>>(
    initialQuery ? "relevance" : "popular",
  );
  const [panelOpen, setPanelOpen] = React.useState(false);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  React.useEffect(() => {
    setQuery(initialQuery);
    if (initialQuery) setSort("relevance");
  }, [initialQuery]);

  const band = DURATION_BANDS.find((item) => item.id === duration)!;

  const filters = React.useMemo<SearchFilters>(
    () => ({
      query: debouncedQuery || undefined,
      contentTypes:
        lockedContentTypes ?? (contentTypes.length ? contentTypes : undefined),
      categoryIds: categoryIds.length ? categoryIds : undefined,
      accessModels: accessModels.length ? accessModels : undefined,
      ageRatings: ageRatings.length ? ageRatings : undefined,
      languages: languages.length ? languages : undefined,
      countries: countries.length ? countries : undefined,
      minDurationSeconds: band.min,
      maxDurationSeconds: band.max,
      releaseYearFrom: yearFrom ? Number(yearFrom) : undefined,
      releaseYearTo: yearTo ? Number(yearTo) : undefined,
      hasSubtitles: hasSubtitles || undefined,
      freeOnly: freeOnly || undefined,
      sort,
      pageSize: 60,
    }),
    [
      debouncedQuery,
      lockedContentTypes,
      contentTypes,
      categoryIds,
      accessModels,
      ageRatings,
      languages,
      countries,
      band,
      yearFrom,
      yearTo,
      hasSubtitles,
      freeOnly,
      sort,
    ],
  );

  const { data, isLoading } = useSearchVideos(filters);
  // The catalogue's own categories: search filters by their ids.
  const { data: categories = [] } = useCategories();
  const { ids: watchlist, toggle: toggleWatchlist } = useWatchlistAction();

  const relevantCategories = React.useMemo(
    () =>
      lockedContentTypes
        ? categories.filter((category) =>
            lockedContentTypes.includes(category.contentType),
          )
        : categories,
    [categories, lockedContentTypes],
  );

  const activeFilterCount =
    (lockedContentTypes ? 0 : contentTypes.length) +
    (lockedCategoryId ? categoryIds.length - 1 : categoryIds.length) +
    accessModels.length +
    ageRatings.length +
    languages.length +
    countries.length +
    (duration !== "any" ? 1 : 0) +
    (yearFrom ? 1 : 0) +
    (yearTo ? 1 : 0) +
    (hasSubtitles ? 1 : 0) +
    (freeOnly ? 1 : 0);

  const clearAll = () => {
    setContentTypes([]);
    setCategoryIds(lockedCategoryId ? [lockedCategoryId] : []);
    setAccessModels([]);
    setAgeRatings([]);
    setLanguages([]);
    setCountries([]);
    setDuration("any");
    setYearFrom("");
    setYearTo("");
    setHasSubtitles(false);
    setFreeOnly(false);
  };

  const toggle = <T,>(list: T[], value: T, setter: (next: T[]) => void) => {
    setter(
      list.includes(value)
        ? list.filter((item) => item !== value)
        : [...list, value],
    );
  };

  const filterPanel = (
    <div className="space-y-6">
      {!lockedContentTypes ? (
        <FilterGroup label="Content type">
          {(Object.keys(CONTENT_TYPE_LABELS) as ContentType[]).map((type) => (
            <FilterChip
              key={type}
              active={contentTypes.includes(type)}
              onClick={() => toggle(contentTypes, type, setContentTypes)}
              count={
                data?.facets.contentTypes.find((f) => f.value === type)?.count
              }
            >
              {CONTENT_TYPE_LABELS[type]}
            </FilterChip>
          ))}
        </FilterGroup>
      ) : null}

      {/* A section page already offers its categories above the results. */}
      {!lockedContentTypes || lockedCategoryId ? (
        <FilterGroup label="Category">
          {relevantCategories.map((category) => (
            <FilterChip
              key={category.id}
              active={categoryIds.includes(category.id)}
              disabled={category.id === lockedCategoryId}
              onClick={() => toggle(categoryIds, category.id, setCategoryIds)}
            >
              {category.name}
            </FilterChip>
          ))}
        </FilterGroup>
      ) : null}

      <FilterGroup label="Price">
        {PRICE_OPTIONS.map((option) => {
          const active = option.models.every((model) => accessModels.includes(model));
          const counts = option.models.map(
            (model) => data?.facets.accessModels.find((f) => f.value === model)?.count,
          );
          return (
            <FilterChip
              key={option.label}
              active={active}
              onClick={() =>
                setAccessModels(
                  active
                    ? accessModels.filter((model) => !option.models.includes(model))
                    : [...new Set([...accessModels, ...option.models])],
                )
              }
              count={counts.some((c) => c !== undefined) ? counts.reduce<number>((a, c) => a + (c ?? 0), 0) : undefined}
            >
              {option.label}
            </FilterChip>
          );
        })}
      </FilterGroup>

      <FilterGroup label="Duration">
        {DURATION_BANDS.map((item) => (
          <FilterChip
            key={item.id}
            active={duration === item.id}
            onClick={() => setDuration(item.id)}
          >
            {item.label}
          </FilterChip>
        ))}
      </FilterGroup>

      <FilterGroup label="Age rating">
        {AGE_RATINGS.map((rating) => (
          <FilterChip
            key={rating}
            active={ageRatings.includes(rating)}
            onClick={() => toggle(ageRatings, rating, setAgeRatings)}
          >
            {ageRatingLabel(rating)}
          </FilterChip>
        ))}
      </FilterGroup>

      <FilterGroup label="Language">
        {(data?.facets.languages ?? []).slice(0, 10).map((facet) => (
          <FilterChip
            key={facet.value}
            active={languages.includes(facet.value)}
            onClick={() => toggle(languages, facet.value, setLanguages)}
            count={facet.count}
          >
            {facet.value}
          </FilterChip>
        ))}
        <FilterChip
          active={hasSubtitles}
          onClick={() => setHasSubtitles((v) => !v)}
        >
          Has subtitles
        </FilterChip>
      </FilterGroup>

      <FilterGroup label="Country of origin">
        {(data?.facets.countries ?? []).slice(0, 10).map((facet) => (
          <FilterChip
            key={facet.value}
            active={countries.includes(facet.value)}
            onClick={() => toggle(countries, facet.value, setCountries)}
            count={facet.count}
          >
            {facet.value}
          </FilterChip>
        ))}
      </FilterGroup>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Released from" htmlFor="year-from">
          <Input
            id="year-from"
            type="number"
            inputMode="numeric"
            placeholder="1978"
            value={yearFrom}
            onChange={(event) => setYearFrom(event.target.value)}
            sizeVariant="sm"
          />
        </Field>
        <Field label="Released to" htmlFor="year-to">
          <Input
            id="year-to"
            type="number"
            inputMode="numeric"
            placeholder="2026"
            value={yearTo}
            onChange={(event) => setYearTo(event.target.value)}
            sizeVariant="sm"
          />
        </Field>
      </div>

      {activeFilterCount > 0 ? (
        <Button variant="ghost" size="sm" onClick={clearAll} block>
          <IconX />
          Clear {activeFilterCount} filter{activeFilterCount === 1 ? "" : "s"}
        </Button>
      ) : null}
    </div>
  );

  const heading = (
    <>
      <h1 className="font-display text-4xl font-bold leading-none text-fg sm:text-5xl lg:text-6xl">
        {title}
      </h1>
      {description ? (
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-fg-muted">
          {description}
        </p>
      ) : null}
    </>
  );
  // Search opens on its box; every other page opens on its pictures.
  const banner = layout !== "album" && !showQueryField;

  return (
    <div>
      {banner ? (
        <BrowseBanner
          back={back}
          title={title}
          description={description}
          videos={data?.items ?? []}
        />
      ) : null}
      <div
        className={cn(
          "px-4 pb-8 sm:px-6 sm:pb-12 lg:px-10",
          banner ? "pt-2" : "pt-8 sm:pt-12",
        )}
      >
        {layout === "album" ? (
          <div className="relative isolate -mx-4 -mt-8 px-4 pt-10 sm:-mx-6 sm:-mt-12 sm:px-6 sm:pt-16 lg:-mx-10 lg:px-10 lg:pb-12 lg:pt-28">
            <SleeveFan tracks={data?.items ?? []} />
            {heading}
            <ListenActions tracks={data?.items ?? []} />
          </div>
        ) : showQueryField ? (
          <div className="mx-auto max-w-3xl text-center [&_p]:mx-auto">
            {heading}
          </div>
        ) : null}

        {showQueryField ? (
          <div className="mx-auto mt-8 max-w-3xl">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search titles, creators, cast, businesses…"
              aria-label="Search"
              leading={<IconSearch />}
              className="h-16 rounded-full text-base shadow-lg"
            />
          </div>
        ) : null}

        <div className="mt-8 flex gap-10 lg:mt-12">
          <aside
            className={cn(
              "w-72 shrink-0",
              panelOpen
                ? "fixed inset-0 z-50 w-full overflow-y-auto bg-bg px-5 py-5 lg:static lg:z-auto lg:w-72 lg:self-start lg:rounded-xl lg:border lg:border-border lg:bg-surface/60 lg:p-6"
                : "hidden self-start rounded-xl border border-border bg-surface/60 p-6 lg:block",
            )}
          >
            {panelOpen ? (
              <div className="mb-4 flex items-center justify-between lg:hidden">
                <p className="font-display text-lg font-semibold">Filters</p>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Close filters"
                  onClick={() => setPanelOpen(false)}
                >
                  <IconX />
                </Button>
              </div>
            ) : null}
            {filterPanel}
            {panelOpen ? (
              <Button
                variant="primary"
                block
                className="mt-6 lg:hidden"
                onClick={() => setPanelOpen(false)}
              >
                Show {formatNumber(data?.total ?? 0)} results
              </Button>
            ) : null}
          </aside>

          <div className="min-w-0 flex-1">
            <div className="mb-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <p className="text-sm text-fg-muted nx-tnum">
                {isLoading
                  ? "Searching…"
                  : `${formatNumber(data?.total ?? 0)} ${
                      (data?.total ?? 0) === 1 ? "title" : "titles"
                    }`}
                {debouncedQuery ? ` for “${debouncedQuery}”` : ""}
              </p>
              <div className="flex min-w-0 max-w-full items-center gap-2">
                <div className="min-w-0 overflow-x-auto [scrollbar-width:none]">
                  <Segmented
                    label="Sort results"
                    items={SORTS.filter(
                      (item) =>
                        item.value !== "relevance" ||
                        debouncedQuery ||
                        sort === "relevance",
                    )}
                    value={sort}
                    onChange={setSort}
                  />
                </div>
                <Button
                  variant="secondary"
                  onClick={() => setPanelOpen((current) => !current)}
                  className="shrink-0 lg:hidden"
                >
                  <IconAdjustmentsHorizontal />
                  Filters
                  {activeFilterCount > 0 ? (
                    <Badge tone="accent" size="sm">
                      {activeFilterCount}
                    </Badge>
                  ) : null}
                </Button>
              </div>
            </div>

            {!lockedCategoryId &&
            relevantCategories.length > 1 &&
            lockedContentTypes ? (
              <div className="-mx-4 mb-8 overflow-x-auto px-4 py-1.5 [scrollbar-width:none] sm:mx-0 sm:px-0">
                <div
                  role="group"
                  aria-label="Category"
                  className="flex w-max gap-2"
                >
                  <Chip
                    active={categoryIds.length === 0}
                    onClick={() => setCategoryIds([])}
                  >
                    Everything
                  </Chip>
                  {relevantCategories.map((category) => (
                    <Chip
                      key={category.id}
                      active={categoryIds.includes(category.id)}
                      onClick={() =>
                        toggle(categoryIds, category.id, setCategoryIds)
                      }
                    >
                      {category.name}
                    </Chip>
                  ))}
                </div>
              </div>
            ) : null}

            {isLoading ? (
              <RailSkeleton count={12} wide={layout === "wide"} />
            ) : data && data.items.length > 0 && layout === "album" ? (
              <TrackGrid
                tracks={data.items}
                watchlist={watchlist}
                onToggleWatchlist={toggleWatchlist}
              />
            ) : data && data.items.length > 0 ? (
              <VideoGrid
                videos={data.items}
                layout={layout === "poster" ? "poster" : "wide"}
                watchlist={watchlist}
                onToggleWatchlist={toggleWatchlist}
              />
            ) : (
              <EmptyState
                icon={<IconMoodEmpty />}
                title="Nothing matches those filters"
                description="Try widening the age rating, removing a language filter, or clearing the release-year range."
                action={
                  activeFilterCount > 0
                    ? { label: "Clear all filters", onClick: clearAll }
                    : { label: "Browse everything", href: "/explore" }
                }
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function FilterGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h2 className="mb-2.5 text-sm font-semibold text-fg [font-stretch:100%]">
        {label}
      </h2>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
  count,
  disabled,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  count?: number;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.8125rem] leading-4 transition-[color,background-color,border-color,transform] duration-300 hover:-translate-y-0.5",
        active
          ? "border-accent bg-accent font-semibold text-accent-fg"
          : "border-border-strong/60 text-fg-muted hover:border-accent hover:text-fg",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      {children}
      {count != null ? (
        <span
          className={cn(
            "text-2xs nx-tnum",
            active ? "text-accent-fg" : "text-fg-subtle",
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}
