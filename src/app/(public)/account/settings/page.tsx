"use client";

import { ageRatingLabel } from "@/lib/age-rating";
import {
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTv,
  IconLock,
  IconShieldLock,
  IconTrash,
} from "@tabler/icons-react";
import * as React from "react";
import { useTheme } from "@/app/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Switch } from "@/components/ui/field";
import { ConfirmModal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import {
  useCurrentUser,
  useRequestCountry,
  useSetRequestCountry,
  useSignedInDevices,
  useSignOutDevice,
  useSubscriptions,
  useUpdateUser,
} from "@/lib/mock-api/hooks";
import type { AgeRating } from "@/lib/mock-api/types";
import { closeAccount, looksLikeRealId } from "@/lib/mock-api";
import { usePlaybackPreference } from "@/lib/playback-preferences";
import { relativeTime } from "@/lib/utils";

const DEVICE_ICONS = { desktop: <IconDeviceDesktop />, mobile: <IconDeviceMobile />, tv: <IconDeviceTv /> };

const COUNTRIES = ["GB", "IE", "DE", "FR", "PT", "ES", "US", "CA", "AU", "LK"];

export default function SettingsPage() {
  const { data: user } = useCurrentUser();
  const { data: subscriptions = [] } = useSubscriptions();
  const updateUser = useUpdateUser();
  const { data: requestCountry } = useRequestCountry();
  const setRequestCountry = useSetRequestCountry();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();

  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [closing, setClosing] = React.useState(false);
  const [autoplayNext, setAutoplayNext] = usePlaybackPreference("autoplayNext");
  const [dataSaver, setDataSaver] = usePlaybackPreference("dataSaver");
  const { data: devices = [], isLoading: devicesLoading } = useSignedInDevices();
  const signOutDevice = useSignOutDevice();

  if (!user) return null;

  // The real `plan` field (checkRealPlanActive()'s own source of truth), not string
  // matching against `id`/`name` — the display name is just marketing copy
  // (PLAN_DISPLAY[plan].name) and silently drifts from the real plan the moment that
  // copy changes; found live as a real, if currently masked, correctness bug.
  const hasFamilyPlan = subscriptions.some((s) => s.status === "active" && s.plan === "family");

  const isRealAccount = looksLikeRealId(user.id);

  const signOut = (id?: string, name?: string) =>
    signOutDevice.mutate(id, {
      onSuccess: () => toast({ title: name ? `Signed out of ${name}` : "Signed out everywhere else" }),
      onError: (error) => toast({ title: "Couldn't sign that device out", description: error.message, tone: "error" }),
    });

  const close = async () => {
    setClosing(true);
    try {
      await closeAccount();
      // A full page load, so nothing of the closed account stays on screen.
      window.location.assign("/");
    } catch (error) {
      setClosing(false);
      setDeleteOpen(false);
      toast({
        title: "Your account is still open",
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Appearance */}
      <Card>
        <CardHeader
          title="Appearance"
          description="Viewing surfaces — the player, video pages and live — always stay dark. This controls the rest of the interface."
        />
        <CardBody>
          <Field label="Theme" htmlFor="theme">
            <Select
              id="theme"
              value={theme}
              onChange={(event) => setTheme(event.target.value as "dark" | "light")}
              className="max-w-xs"
            >
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </Select>
          </Field>
        </CardBody>
      </Card>

      {/* Playback & region */}
      <Card>
        <CardHeader
          title="Playback & region"
          description={
            isRealAccount
              ? "Some titles are only available in certain countries. Nexus goes by the country you're watching from."
              : "Region determines which titles are licensed to you. Change it to see geo-restriction states in the player."
          }
        />
        <CardBody className="space-y-4">
          {isRealAccount ? null : (
            <Field
              label="Simulated request country"
              htmlFor="region"
              hint="Prototype control. Setting this to a blocked territory makes restricted titles show the geo-restriction surface."
            >
              <Select
                id="region"
                value={requestCountry ?? "GB"}
                onChange={(event) => {
                  setRequestCountry.mutate(event.target.value);
                  toast({
                    title: `Region set to ${event.target.value}`,
                    description: "Entitlement checks now run against this territory.",
                    tone: "info",
                  });
                }}
                className="max-w-xs"
              >
                {COUNTRIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <Switch
            checked={autoplayNext}
            onCheckedChange={setAutoplayNext}
            label="Autoplay the next episode"
            description="When an episode of a video series ends, the next one opens. Saved on this device."
          />
          <Switch
            checked={dataSaver}
            onCheckedChange={setDataSaver}
            label="Data saver"
            description="Nothing from a video is downloaded until you press play. Saved on this device."
          />
        </CardBody>
      </Card>

      {/* Privacy */}
      <Card>
        <CardHeader title="Privacy" description="What Nexus may use your activity for." />
        <CardBody className="space-y-4">
          <Switch
            checked={user.privacy.personalisedRecommendations}
            onCheckedChange={(value) =>
              updateUser.mutate({
                privacy: { ...user.privacy, personalisedRecommendations: value },
              })
            }
            label="Personalised recommendations"
            description="Uses watch history to order rails and suggestions."
          />
          <Switch
            checked={user.privacy.personalisedAds}
            onCheckedChange={(value) =>
              updateUser.mutate({
                privacy: { ...user.privacy, personalisedAds: value },
              })
            }
            label="Personalised advertising"
            description="Advertising still appears when off, but is not targeted using your activity."
          />
          <Switch
            checked={user.privacy.watchlistPublic}
            onCheckedChange={(value) =>
              updateUser.mutate({
                privacy: { ...user.privacy, watchlistPublic: value },
              })
            }
            label="Public watchlist"
            description="Lets others see what you have saved."
          />
        </CardBody>
      </Card>

      {/* Parental controls */}
      {hasFamilyPlan ? (
        <Card>
          <CardHeader
            title="Parental controls"
            description="Applies across profiles that are not PIN-protected."
          />
          <CardBody className="space-y-4">
            <Switch
              checked={user.parentalControls.enabled}
              onCheckedChange={(value) =>
                updateUser.mutate({
                  parentalControls: { ...user.parentalControls, enabled: value },
                })
              }
              label="Restrict content by age rating"
            />
            {user.parentalControls.enabled ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Maximum age rating" htmlFor="max-age">
                  <Select
                    id="max-age"
                    value={user.parentalControls.maxAgeRating}
                    onChange={(event) =>
                      updateUser.mutate({
                        parentalControls: {
                          ...user.parentalControls,
                          maxAgeRating: event.target.value as AgeRating,
                        },
                      })
                    }
                  >
                    {(["U", "PG", "12", "15", "18"] as AgeRating[]).map((rating) => (
                      <option key={rating} value={rating}>
                        {ageRatingLabel(rating)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Parental PIN" htmlFor="pin" hint="Four digits. Never displayed once set.">
                  <Input
                    id="pin"
                    type="password"
                    value={user.parentalControls.pin}
                    readOnly
                    leading={<IconLock />}
                  />
                </Field>
              </div>
            ) : null}
          </CardBody>
        </Card>
      ) : (
        <Card className="border-accent/30 bg-accent/5">
          <CardHeader
            title="Parental controls"
            description="Parental controls, age rating filters, and profile PIN locks are exclusive to Nexus Family Plan subscribers."
            action={
              <Button variant="primary" size="sm" href="/plans">
                Upgrade to Family
              </Button>
            }
          />
          <CardBody className="border-t border-border/50 pt-4">
            <p className="text-xs text-fg-muted">
              Upgrade your subscription to set up parental PIN locks, age rating filters (U, PG, 12, 15, 18+), and Kids Mode profiles for up to 5 family members.
            </p>
          </CardBody>
        </Card>
      )}

      {/* Security */}
      <Card>
        <CardHeader title="Security" description="Sign-in and session management." />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3.5">
            <div className="flex items-center gap-3">
              <IconShieldLock className="size-5 text-accent" />
              <div>
                <p className="text-sm font-medium text-fg">
                  Multi-factor authentication
                </p>
                <p className="mt-0.5 text-xs text-fg-muted">
                  {isRealAccount
                    ? "A second step when you sign in. It isn't available on Nexus yet."
                    : "Required for advertiser, producer and organisation roles."}
                </p>
              </div>
            </div>
            <Badge tone={user.mfaEnabled ? "published" : "pending"} size="sm">
              {user.mfaEnabled ? "Enabled" : isRealAccount ? "Not available yet" : "Not set up"}
            </Badge>
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-fg-subtle">Signed-in devices</p>
              {devices.length > 1 ? (
                <Button variant="ghost" size="xs" loading={signOutDevice.isPending} onClick={() => signOut()}>
                  Sign out everywhere else
                </Button>
              ) : null}
            </div>
            {devicesLoading ? (
              <div className="nx-skeleton h-16 rounded-lg" />
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                {devices.map((device) => (
                  <li key={device.id} className="flex items-center gap-3 px-3.5 py-3">
                    <span className="text-fg-subtle [&_svg]:size-5">{DEVICE_ICONS[device.kind]}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-fg">{device.name}</p>
                      <p className="text-xs text-fg-subtle">Signed in {relativeTime(device.signedInAt)}</p>
                    </div>
                    {device.current ? (
                      <Badge tone="published" size="sm">
                        This device
                      </Badge>
                    ) : (
                      <Button
                        variant="ghost"
                        size="xs"
                        disabled={signOutDevice.isPending}
                        aria-label={`Sign out of ${device.name}`}
                        onClick={() => signOut(device.id, device.name)}
                      >
                        Sign out
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardBody>
      </Card>

      {/* Danger zone */}
      <Card className="border-danger/30">
        <CardHeader
          title={<span className="text-danger">Close your account</span>}
          description="Signs you out everywhere and stops you signing in again."
        />
        <CardBody>
          <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
            <IconTrash />
            Close account
          </Button>
        </CardBody>
      </Card>

      <ConfirmModal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void close()}
        loading={closing}
        title="Close this account?"
        description="You lose access to purchased titles, rentals and your channel's tools straight away. Videos on your channel stay up, so archive or delete them first if you want them gone. Only MYHitch support can reopen the account."
        confirmLabel="Yes, close it"
      />
    </div>
  );
}
