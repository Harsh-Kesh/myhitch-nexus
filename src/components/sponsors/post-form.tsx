"use client";

import { IconPlus, IconTrash } from "@tabler/icons-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardFooter, CardHeader } from "@/components/ui/card";
import { Chip } from "@/components/ui/choice";
import { Field, Input, RadioCard, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { ExchangeError, useCreateExchangePost, usePublishedVideos, type PostKind } from "./exchange";
import { ExchangeProblem } from "./exchange-notice";
import {
  checkPost,
  dayFromNow,
  EMPTY_DRAFT,
  LIMIT,
  type PackageDraft,
  type PostDraft,
  type PostErrors,
} from "./post-rules";

const KINDS: Array<{ value: PostKind; title: string; description: string }> = [
  { value: "wanted", title: "Find a sponsor", description: "You have something for a sponsor to support." },
  { value: "available", title: "Sponsor others", description: "You're ready to support someone else." },
  { value: "project", title: "Find a partner", description: "You need a partner, supplier or buyer." },
];

const NEEDS = [
  { value: "money", label: "Money" },
  { value: "goods", label: "Goods" },
  { value: "venue", label: "Venue" },
  { value: "services", label: "Services" },
];

const LOOKING_FOR = [
  { value: "partner", label: "Partner" },
  { value: "supplier", label: "Supplier" },
  { value: "distributor", label: "Distributor" },
  { value: "buyer", label: "Buyer" },
  { value: "services", label: "Services" },
  { value: "other", label: "Something else" },
];

function ChipGroup({
  id,
  label,
  options,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  options: Array<{ value: string; label: string }>;
  value: string[];
  onChange: (value: string[]) => void;
  error?: string;
}) {
  return (
    <div className="space-y-2" role="group" aria-labelledby={id} data-invalid={error ? "" : undefined}>
      <p id={id} className="text-sm font-medium leading-tight text-fg">
        {label}
        <span className="text-accent"> *</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const active = value.includes(option.value);
          return (
            <Chip
              key={option.value}
              active={active}
              onClick={() =>
                onChange(active ? value.filter((v) => v !== option.value) : [...value, option.value])
              }
            >
              {option.label}
            </Chip>
          );
        })}
      </div>
      {error ? (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : (
        <p className="text-xs text-fg-subtle">Choose one or more.</p>
      )}
    </div>
  );
}

function PackageFields({
  item,
  number,
  errors,
  onChange,
  onRemove,
}: {
  item: PackageDraft;
  number: number;
  errors: PostErrors;
  onChange: (change: Partial<PackageDraft>) => void;
  onRemove: () => void;
}) {
  const nameError = errors[`name-${item.key}`];
  const priceError = errors[`price-${item.key}`];
  return (
    <div
      role="group"
      aria-label={`Package ${number}`}
      className="space-y-3 rounded-lg border border-border bg-surface-2/60 p-4"
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto]">
        <Field label="Package name" htmlFor={`pk-name-${item.key}`} required error={nameError}>
          <Input
            id={`pk-name-${item.key}`}
            value={item.name}
            maxLength={LIMIT.packageName}
            invalid={Boolean(nameError)}
            onChange={(event) => onChange({ name: event.target.value })}
          />
        </Field>
        <Field label="Price (A$)" htmlFor={`pk-price-${item.key}`} required error={priceError}>
          <Input
            id={`pk-price-${item.key}`}
            value={item.price}
            inputMode="decimal"
            invalid={Boolean(priceError)}
            onChange={(event) => onChange({ price: event.target.value })}
          />
        </Field>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="sm:mt-6"
          aria-label={`Remove package ${number}`}
          onClick={onRemove}
        >
          <IconTrash />
        </Button>
      </div>
      <Field
        label="What the sponsor gets"
        htmlFor={`pk-gives-${item.key}`}
        aside={`${item.gives.length}/${LIMIT.gives}`}
      >
        <Textarea
          id={`pk-gives-${item.key}`}
          rows={2}
          value={item.gives}
          maxLength={LIMIT.gives}
          onChange={(event) => onChange({ gives: event.target.value })}
        />
      </Field>
    </div>
  );
}

export function PostForm({ channelId }: { channelId: string }) {
  const { toast } = useToast();
  const create = useCreateExchangePost(channelId);
  const { data: videos = [], isError: videosFailed } = usePublishedVideos(channelId);
  const [draft, setDraft] = React.useState<PostDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = React.useState<PostErrors>({});
  const formRef = React.useRef<HTMLFormElement>(null);
  const nextKey = React.useRef(1);

  const set = <K extends keyof PostDraft>(field: K, value: PostDraft[K], fixed: string = field) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      const rest = { ...current };
      delete rest[fixed];
      return rest;
    });
  };

  const changePackage = (key: number, change: Partial<PackageDraft>) =>
    set(
      "packages",
      draft.packages.map((item) => (item.key === key ? { ...item, ...change } : item)),
      `${Object.keys(change)[0]}-${key}`,
    );

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (create.isPending) return;
    const { post, errors: found } = checkPost(draft);
    setErrors(found);
    if (Object.keys(found).length) {
      window.requestAnimationFrame(() =>
        formRef.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] button')
          ?.focus(),
      );
      return;
    }
    create.mutate(post, {
      onSuccess: ({ post: made }) => {
        setDraft(EMPTY_DRAFT);
        const live = made.status === "open";
        toast({
          title: live ? "Your post is live on MYHitch" : "Your post was sent",
          description: live ? undefined : "MYHitch checks it before others can see it.",
        });
      },
    });
  };

  const maybeSent = create.error instanceof ExchangeError && create.error.code === "hub_down";

  return (
    <Card>
      <form ref={formRef} onSubmit={submit} noValidate aria-label="New post">
        <CardHeader
          title="New post"
          description="Other businesses find it in MYHitch, where they can send you an offer."
        />
        <CardBody className="space-y-6">
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-fg">What do you want to do?</legend>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {KINDS.map((kind) => (
                <RadioCard
                  key={kind.value}
                  name="exchange-kind"
                  value={kind.value}
                  checked={draft.kind === kind.value}
                  onChange={(value) => set("kind", value as PostKind)}
                  title={kind.title}
                  description={kind.description}
                  size="sm"
                />
              ))}
            </div>
          </fieldset>

          <Field
            label="Title"
            htmlFor="ex-title"
            required
            error={errors.title}
            aside={`${draft.title.length}/${LIMIT.title}`}
          >
            <Input
              id="ex-title"
              value={draft.title}
              maxLength={LIMIT.title}
              invalid={Boolean(errors.title)}
              onChange={(event) => set("title", event.target.value)}
            />
          </Field>

          <Field
            label="Description"
            htmlFor="ex-body"
            hint="What you're doing, who it reaches, and what the other business gets."
            aside={`${draft.body.length}/${LIMIT.body}`}
          >
            <Textarea
              id="ex-body"
              rows={5}
              value={draft.body}
              maxLength={LIMIT.body}
              onChange={(event) => set("body", event.target.value)}
            />
          </Field>

          {draft.kind === "project" ? (
            <ChipGroup
              id="ex-looking"
              label="Who are you looking for?"
              options={LOOKING_FOR}
              value={draft.lookingFor}
              onChange={(value) => set("lookingFor", value)}
              error={errors.lookingFor}
            />
          ) : (
            <ChipGroup
              id="ex-needs"
              label={draft.kind === "wanted" ? "What do you need?" : "What can you offer?"}
              options={NEEDS}
              value={draft.needs}
              onChange={(value) => set("needs", value)}
              error={errors.needs}
            />
          )}

          {draft.kind === "wanted" ? (
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium text-fg">Sponsor packages</p>
                <p className="mt-1 text-xs text-fg-subtle">
                  Optional. Set prices a sponsor can choose from, up to {LIMIT.packages}.
                </p>
              </div>
              {draft.packages.map((item, index) => (
                <PackageFields
                  key={item.key}
                  item={item}
                  number={index + 1}
                  errors={errors}
                  onChange={(change) => changePackage(item.key, change)}
                  onRemove={() =>
                    set(
                      "packages",
                      draft.packages.filter((other) => other.key !== item.key),
                    )
                  }
                />
              ))}
              {draft.packages.length < LIMIT.packages ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    set("packages", [
                      ...draft.packages,
                      { key: nextKey.current++, name: "", price: "", gives: "" },
                    ])
                  }
                >
                  <IconPlus />
                  Add a package
                </Button>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Budget (A$)" htmlFor="ex-budget" error={errors.budget} hint="Optional.">
              <Input
                id="ex-budget"
                value={draft.budget}
                inputMode="decimal"
                invalid={Boolean(errors.budget)}
                onChange={(event) => set("budget", event.target.value)}
              />
            </Field>
            <Field label="Closing date" htmlFor="ex-closes" error={errors.closesOn} hint="Optional.">
              <Input
                id="ex-closes"
                type="date"
                value={draft.closesOn}
                min={dayFromNow(0)}
                max={dayFromNow(LIMIT.closesInDays)}
                invalid={Boolean(errors.closesOn)}
                onChange={(event) => set("closesOn", event.target.value)}
              />
            </Field>
            <Field label="City" htmlFor="ex-city" hint="Optional.">
              <Input
                id="ex-city"
                value={draft.city}
                maxLength={LIMIT.city}
                onChange={(event) => set("city", event.target.value)}
              />
            </Field>
            <Field
              label="Video"
              htmlFor="ex-video"
              hint={
                videosFailed
                  ? "Your videos didn't load. You can still post without one."
                  : "Optional. Only published videos can be added."
              }
            >
              <Select
                id="ex-video"
                value={draft.itemId}
                onChange={(event) => set("itemId", event.target.value)}
              >
                <option value="">No video</option>
                {videos.map((video) => (
                  <option key={video.id} value={video.id}>
                    {video.title}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {create.error ? (
            <div className="space-y-2">
              <ExchangeProblem error={create.error} />
              {maybeSent ? (
                <p className="text-xs text-fg-muted">
                  Look in My posts before you try again. Your post may already be there.
                </p>
              ) : null}
            </div>
          ) : null}
        </CardBody>
        <CardFooter className="justify-between">
          <p className="text-xs text-fg-muted" aria-live="polite">
            {create.isPending ? "Sending. This can take a minute or two." : "Up to 10 posts a day."}
          </p>
          <Button type="submit" variant="primary" loading={create.isPending}>
            Send post
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
