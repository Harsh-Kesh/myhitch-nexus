"use client";

import { IconArrowLeft } from "@tabler/icons-react";
import { useParams } from "next/navigation";
import { BrowseView } from "@/components/discovery/browse-view";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { CONTENT_TYPE_LABELS } from "@/lib/mock-api/data/categories";
import { useCategory } from "@/lib/mock-api/hooks";

export function CategoryClient() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug ?? "";
  const { data: category, isLoading } = useCategory(slug);

  if (isLoading) {
    return (
      <div className="px-4 py-10 sm:px-6 lg:px-10">
        <div className="nx-skeleton h-9 w-64 rounded" />
      </div>
    );
  }

  if (!category) {
    return (
      <div className="px-4 py-16 sm:px-6 lg:px-10">
        <EmptyState
          title="Category not found"
          description={`No category matches “${slug}”. It may have been renamed or removed from platform settings.`}
          action={{ label: "Browse all categories", href: "/explore" }}
        />
      </div>
    );
  }

  return (
    <BrowseView
      title={category.name}
      description={
        category.description ||
        `Everything in ${category.name}, from ${CONTENT_TYPE_LABELS[category.contentType].toLowerCase()} and beyond.`
      }
      lockedCategoryId={category.id}
      layout={
        category.contentType === "film" ||
        category.contentType === "entertainment"
          ? "poster"
          : "wide"
      }
      back={
        <Button variant="overlay" size="sm" href="/explore" className="mb-5">
          <IconArrowLeft />
          All categories
        </Button>
      }
    />
  );
}
