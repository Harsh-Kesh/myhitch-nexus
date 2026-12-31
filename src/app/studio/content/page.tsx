"use client";

import { ageRatingLabel } from "@/lib/age-rating";
import {
  IconChartBar,
  IconDots,
  IconEdit,
  IconArchive,
  IconEye,
  IconTrash,
  IconUpload,
  IconVideoOff,
} from "@tabler/icons-react";
import Link from "next/link";
import * as React from "react";
import { Filters, SearchField } from "@/components/dashboard/dashboard";
import { SubtitleFilesPanel } from "@/components/studio/subtitle-files";
import { useListQuery } from "@/components/dashboard/use-list-query";
import { PageBody, PageHeader } from "@/components/layout/workspace-shell";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState, TableSkeleton } from "@/components/ui/empty-state";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/menu";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import { MultiSelect } from "@/components/ui/multi-select";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import {
  useCategories,
  useChannelVideos,
  useDeleteVideo,
  useOwnedChannelId,
  useUpdateVideoDetails,
  useUpdateVideoStatus,
  useVideo,
} from "@/lib/mock-api/hooks";
import { looksLikeRealId, type VideoDetailsPatch } from "@/lib/mock-api";
import { CONTENT_TYPE_LABELS } from "@/lib/mock-api/data/categories";
import type { AccessModel, AgeRating, ContentStatus, Video } from "@/lib/mock-api/types";
import { artworkStyle } from "@/lib/artwork";
import {
  compactNumber,
  formatDate,
  formatDuration,
  formatPercent,
} from "@/lib/utils";

const AGE_RATINGS: AgeRating[] = ["U", "PG", "12", "15", "18"];

const CONTENT_LABELS = [
  "strong-language", "graphic-content", "medical-procedure", "flashing-imagery",
  "political-content", "gambling", "synthetic-media",
].map((value) => ({ value, label: value.replace(/-/g, " ") }));

const ACCESS_MODELS: Array<{ value: AccessModel; label: string }> = [
  { value: "free", label: "Free" },
  { value: "ad-supported", label: "Advertising-supported" },
  { value: "subscription", label: "Requires a paid plan" },
];

export default function StudioContentPage() {
  const { channelId: ownedChannelId } = useOwnedChannelId();
  const channelId = ownedChannelId ?? "";
  const { data: videos = [], isLoading } = useChannelVideos(channelId, true);
  const updateStatus = useUpdateVideoStatus();
  const { toast } = useToast();

  const [tab, setTab] = React.useState<"all" | ContentStatus>("all");
  const [query, setQuery] = useListQuery();
  const [selected, setSelected] = React.useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = React.useState<ContentStatus>("published");
  const [editingVideo, setEditingVideo] = React.useState<Video | null>(null);
  const [deletingVideo, setDeletingVideo] = React.useState<Video | null>(null);
  const deleteVideo = useDeleteVideo();

  const moveTo = (videoId: string, status: ContentStatus) =>
    updateStatus.mutate(
      { videoId, status },
      {
        onSuccess: () => toast({ title: status === "archived" ? "Archived" : `Moved to ${status}` }),
        onError: (error) => toast({ title: "The status didn't change", description: error.message, tone: "error" }),
      },
    );

  const counts = React.useMemo(() => {
    const map: Record<string, number> = {};
    for (const video of videos) map[video.status] = (map[video.status] ?? 0) + 1;
    return map;
  }, [videos]);

  const filtered = videos.filter((video) => {
    if (tab !== "all" && video.status !== tab) return false;
    if (query && !video.title.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  const columns: Array<Column<Video>> = [
    {
      key: "title",
      header: "Video",
      sortValue: (row) => row.title,
      cell: (row) => (
        // Stacked on a phone, so the row's own menu stays on the screen.
        <div className="flex items-center gap-3 max-sm:w-24 max-sm:flex-col max-sm:items-start max-sm:gap-1.5">
          <span
            aria-hidden
            className="relative h-10 w-[4.5rem] shrink-0 rounded"
            style={artworkStyle(row)}
          >
            <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[9px] text-white nx-tnum">
              {formatDuration(row.durationSeconds)}
            </span>
          </span>
          <span className="min-w-0 max-sm:w-full">
            <Link
              href={`/video/${row.id}`}
              className="block truncate font-medium text-fg transition-colors hover:text-accent max-sm:line-clamp-2 max-sm:whitespace-normal"
            >
              {row.title}
            </Link>
            <span className="mt-0.5 block truncate text-2xs text-fg-subtle">
              {row.synopsis}
            </span>
          </span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => row.status,
      cell: (row) => (
        <div>
          <StatusBadge status={row.status} size="sm" />
          {row.scheduledFor ? (
            <p className="mt-1 text-2xs text-fg-subtle nx-tnum">
              {formatDate(row.scheduledFor)}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "access",
      header: "Access",
      secondary: true,
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.pricing.accessModels.slice(0, 2).map((model) => (
            <Badge key={model} tone="outline" size="sm">
              {model.replace("-", " ")}
            </Badge>
          ))}
          {row.pricing.sponsored ? (
            <Badge tone="warning" size="sm">
              sponsored
            </Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: "published",
      header: "Date",
      secondary: true,
      sortValue: (row) => row.publishedAt ?? "",
      cell: (row) => (
        <span className="nx-tnum">
          {row.publishedAt ? formatDate(row.publishedAt) : "—"}
        </span>
      ),
    },
    {
      key: "views",
      header: "Views",
      align: "right",
      hideOnPhone: true,
      sortValue: (row) => row.views,
      cell: (row) => <span className="nx-tnum text-fg">{compactNumber(row.views)}</span>,
    },
    {
      key: "completion",
      header: "Completion",
      align: "right",
      secondary: true,
      sortValue: (row) => row.completionRate,
      cell: (row) => (
        <span className="nx-tnum">{formatPercent(row.completionRate, 0)}</span>
      ),
    },
    {
      key: "comments",
      header: "Comments",
      align: "right",
      secondary: true,
      sortValue: (row) => row.commentCount,
      cell: (row) => <span className="nx-tnum">{compactNumber(row.commentCount)}</span>,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (row) => (
        <Menu
          align="end"
          trigger={
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${row.title}`}>
              <IconDots />
            </Button>
          }
        >
          <MenuItem href={`/video/${row.id}`} icon={<IconEye />}>
            View on Nexus
          </MenuItem>
          <MenuItem href={`/studio/analytics?videoId=${row.id}`} icon={<IconChartBar />}>
            Analytics
          </MenuItem>
          <MenuItem icon={<IconEdit />} onClick={() => setEditingVideo(row)}>
            Edit details
          </MenuItem>
          <MenuSeparator />
          <MenuLabel>Change status</MenuLabel>
                    {(() => {
              let valid: ContentStatus[] = [];
              switch (row.status) {
                case "draft": valid = ["private", "unlisted", "published", "scheduled"]; break;
                case "published": valid = ["private", "unlisted"]; break;
                case "private": valid = ["unlisted", "published", "scheduled", "draft"]; break;
                case "unlisted": valid = ["private", "published", "scheduled", "draft"]; break;
                case "scheduled": valid = ["private", "unlisted", "published", "draft"]; break;
                case "archived": valid = ["private", "unlisted"]; break;
              }
              // Scheduling needs a date, which only the upload steps ask for.
              if (looksLikeRealId(row.id)) valid = valid.filter((status) => status !== "scheduled");
              return valid.map((status) => (
                <MenuItem
                  key={status}
                  onClick={() => moveTo(row.id, status)}
                >
                  {status}
                </MenuItem>
              ));
          })()}
          {row.status !== "archived" && row.status !== "restricted" && row.status !== "rejected" ? (
              <>
                <MenuSeparator />
                <MenuItem
                  icon={<IconArchive />}
                  onClick={() => moveTo(row.id, "archived")}
                >
                  Archive
                </MenuItem>
              </>
            ) : null}
            <MenuSeparator />
            <MenuItem
              danger
              icon={<IconTrash />}
            onClick={() => setDeletingVideo(row)}
          >
            Delete
          </MenuItem>
        </Menu>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Content"
        description="Every video on your channel and the state it is in."
        actions={
          <Button variant="primary" href="/studio/upload">
            <IconUpload />
            Upload
          </Button>
        }
      />

      <PageBody>
        <Tabs
          value={tab}
          onChange={(value) => setTab(value as typeof tab)}
          items={[
            { value: "all", label: "All", count: videos.length },
            { value: "published", label: "Published", count: counts.published ?? 0 },
            { value: "pending", label: "Pending review", count: counts.pending ?? 0 },
            { value: "draft", label: "Drafts", count: counts.draft ?? 0 },
            { value: "scheduled", label: "Scheduled", count: counts.scheduled ?? 0 },
            { value: "restricted", label: "Restricted", count: counts.restricted ?? 0 },
            { value: "archived", label: "Archived", count: counts.archived ?? 0 },
          ]}
        />

        <Filters>
          <SearchField
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search your content"
            aria-label="Search your content"
          />
          {selected.length > 0 ? (
            <div className="ml-auto flex flex-wrap items-center gap-2 rounded border border-border bg-surface-2 px-2.5 py-1.5">
              <span className="text-xs text-fg-muted nx-tnum">
                {selected.length} selected
              </span>
              <Select
                value={bulkStatus}
                onChange={(event) => setBulkStatus(event.target.value as ContentStatus)}
                sizeVariant="sm"
                className="w-36"
                aria-label="Bulk status"
              >
                {["published", "private", "unlisted", "draft", "archived"].map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </Select>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  selected.forEach((videoId) =>
                    updateStatus.mutate({ videoId, status: bulkStatus }),
                  );
                  toast({
                    title: `${selected.length} videos moved to ${bulkStatus}`,
                  });
                  setSelected([]);
                }}
              >
                Apply
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
                Clear
              </Button>
            </div>
          ) : null}
        </Filters>

        {isLoading ? (
          <TableSkeleton rows={8} cols={6} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<IconVideoOff />}
            title={query ? "No matches" : "Nothing here yet"}
            description={
              query
                ? "No videos match that search in this tab."
                : "Upload your first video to get started. Drafts stay private until you publish."
            }
            action={
              query
                ? { label: "Clear search", onClick: () => setQuery("") }
                : { label: "Upload a video", href: "/studio/upload" }
            }
          />
        ) : (
          <DataTable
            columns={columns}
            rows={filtered}
            rowKey={(row) => row.id}
            selectable
            selected={selected}
            onSelectedChange={setSelected}
            pageSize={12}
            caption="Channel content"
          />
        )}
      </PageBody>

      <ConfirmModal
        open={deletingVideo !== null}
        onClose={() => setDeletingVideo(null)}
        loading={deleteVideo.isPending}
        onConfirm={() => {
          if (!deletingVideo) return;
          deleteVideo.mutate(deletingVideo.id, {
            onSuccess: () => toast({ title: "Video deleted" }),
            onError: (error) => toast({ title: "The video wasn't deleted", description: error.message, tone: "error" }),
            onSettled: () => setDeletingVideo(null),
          });
        }}
        title={`Delete "${deletingVideo?.title ?? ""}"?`}
        description="The video, its comments and its views are removed for good. To take it down and keep it, archive it instead."
        confirmLabel="Delete video"
      />

      {editingVideo ? (
        <EditDetailsLoader
          key={editingVideo.id}
          video={editingVideo}
          onClose={() => setEditingVideo(null)}
        />
      ) : null}
    </>
  );
}

/** Real counterpart of the "Edit details" action that used to just show "Editing isn't
 * available yet" — found live 2026-09-26. Covers the fields a creator most often needs to
 * fix post-publish (title, synopsis, categories, tags, age rating, content labels,
 * sponsorship, access model). Deliberately doesn't touch the master file itself (a
 * genuinely different, much larger operation — re-transcode, re-validate) or
 * series/season/episode/subtitle-track assignment, kept out of this first pass to stay
 * reviewable. `key={video.id}` on the caller remounts this fresh per video, so its local
 * state never needs syncing against a changing prop. */
/** The content list's rows leave out categories and tags, which crashed Edit details on a
 * real video. Loads the whole video first; if it can't be loaded, edits the row as it is. */
function EditDetailsLoader({ video, onClose }: { video: Video; onClose: () => void }) {
  const { data, isLoading } = useVideo(video.id);
  if (isLoading) {
    return (
      <Modal open onClose={onClose} title="Edit details" size="lg">
        <p className="py-8 text-center text-sm text-fg-subtle">Loading details…</p>
      </Modal>
    );
  }
  return <EditDetailsModal video={data ?? video} onClose={onClose} />;
}

function EditDetailsModal({ video, onClose }: { video: Video; onClose: () => void }) {
  const { toast } = useToast();
  const { data: categories = [] } = useCategories();
  const updateDetails = useUpdateVideoDetails();

  const [title, setTitle] = React.useState(video.title);
  const [description, setDescription] = React.useState(video.synopsis);
  const [categoryIds, setCategoryIds] = React.useState<string[]>(video.categoryIds ?? []);
  const [tags, setTags] = React.useState<string[]>(video.tags ?? []);
  const [tagDraft, setTagDraft] = React.useState("");
  const [ageRating, setAgeRating] = React.useState<AgeRating>(video.rights.ageRating);
  const [contentLabels, setContentLabels] = React.useState<string[]>(video.rights.contentLabels ?? []);
  const [accessModels, setAccessModels] = React.useState<AccessModel[]>(video.pricing.accessModels ?? []);
  const [sponsored, setSponsored] = React.useState(Boolean(video.pricing.sponsored));
  const [sponsorName, setSponsorName] = React.useState(video.pricing.sponsorName ?? "");

  const canSave = title.trim().length >= 3 && categoryIds.length > 0;

  const handleSave = async () => {
    const patch: VideoDetailsPatch = {
      title: title.trim(),
      description,
      categoryIds,
      tags,
      rights: {
        declaredOwner: video.rights.declaredOwner,
        ownershipConfirmed: video.rights.ownershipConfirmed,
        licenceStart: video.rights.licenceStart,
        licenceEnd: video.rights.licenceEnd,
        permittedCountries: video.rights.permittedCountries,
        blockedCountries: video.rights.blockedCountries,
        ageRating,
        contentLabels,
      },
      pricing: {
        accessModels,
        sponsored,
        sponsorName: sponsored ? sponsorName.trim() || undefined : undefined,
      },
    };
    try {
      await updateDetails.mutateAsync({ videoId: video.id, patch });
      toast({ title: "Details updated" });
      onClose();
    } catch (err) {
      toast({
        tone: "error",
        title: "Couldn't update details",
        description: err instanceof Error ? err.message : "Something went wrong.",
      });
    }
  };

  return (
    <Modal open onClose={onClose} title="Edit details" size="lg">
      <div className="space-y-4">
        <Field label="Title" htmlFor="edit-title">
          <Input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Description" htmlFor="edit-description">
          <Textarea
            id="edit-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
          />
        </Field>
        <Field label="Categories" htmlFor="edit-categories" hint="At least one is required.">
          <MultiSelect
            id="edit-categories"
            options={categories.map((category) => ({
              value: category.id,
              label: category.name,
              group: CONTENT_TYPE_LABELS[category.contentType],
            }))}
            value={categoryIds}
            onChange={setCategoryIds}
            placeholder="Choose at least one"
          />
        </Field>
        <Field label="Tags" htmlFor="edit-tags" hint="Press Enter to add.">
          <Input
            id="edit-tags"
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && tagDraft.trim()) {
                e.preventDefault();
                setTags((current) => Array.from(new Set([...current, tagDraft.trim()])));
                setTagDraft("");
              }
            }}
            placeholder="cinematography, lenses, tutorial"
          />
          {tags.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <Badge key={tag} tone="outline" size="sm" className="gap-1">
                  {tag}
                  <button
                    type="button"
                    aria-label={`Remove ${tag}`}
                    onClick={() => setTags((current) => current.filter((t) => t !== tag))}
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
          ) : null}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Age rating" htmlFor="edit-age-rating">
            <Select id="edit-age-rating" value={ageRating} onChange={(e) => setAgeRating(e.target.value as AgeRating)}>
              {AGE_RATINGS.map((rating) => (
                <option key={rating} value={rating}>
                  {ageRatingLabel(rating)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Access" htmlFor="edit-access">
            <Select
              id="edit-access"
              value={accessModels[0] ?? "free"}
              onChange={(e) => setAccessModels([e.target.value as AccessModel])}
            >
              {ACCESS_MODELS.map((model) => (
                <option key={model.value} value={model.value}>
                  {model.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Content labels" htmlFor="edit-labels">
          <MultiSelect
            id="edit-labels"
            options={CONTENT_LABELS}
            value={contentLabels}
            onChange={setContentLabels}
            placeholder="None"
          />
        </Field>
        <Checkbox
          checked={sponsored}
          onChange={(e) => setSponsored(e.target.checked)}
          label="Paid partnership / sponsored content"
        />
        {sponsored ? (
          <Field label="Sponsor name" htmlFor="edit-sponsor-name">
            <Input id="edit-sponsor-name" value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} />
          </Field>
        ) : null}
        {/* Saved straight away, apart from Save changes: each file is its own upload. */}
        {looksLikeRealId(video.id) ? <SubtitleFilesPanel videoId={video.id} /> : null}
      </div>
      <div className="mt-5 flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" loading={updateDetails.isPending} disabled={!canSave} onClick={handleSave}>
          Save changes
        </Button>
      </div>
    </Modal>
  );
}
