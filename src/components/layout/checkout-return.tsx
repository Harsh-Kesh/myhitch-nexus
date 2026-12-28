"use client";

// Coming back from Stripe Checkout on any page but a video's (the video page has its own):
// the pricing page, the account pages, the Business pages. Confirms the caller's own
// session straight away, the same way as the video page, so a paid subscription shows
// without waiting for Stripe's notice (which can be late, or, on Dev and Pre, never come).
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useToast } from "@/components/ui/toast";

const STILL = {
  title: "Still confirming your payment",
  description: "This can take a few seconds. Refresh the page if your plan doesn't show shortly.",
  tone: "info" as const,
};

export function CheckoutReturn() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const router = useRouter();

  React.useEffect(() => {
    if (window.location.pathname.startsWith("/video/")) return;
    const url = new URL(window.location.href);
    const checkout = url.searchParams.get("checkout");
    if (checkout !== "success" && checkout !== "cancelled") return;
    const sessionId = url.searchParams.get("session_id");
    url.searchParams.delete("checkout");
    url.searchParams.delete("session_id");
    router.replace(url.pathname + url.search + url.hash, { scroll: false });

    if (checkout === "cancelled") {
      toast({ title: "Checkout cancelled", description: "No payment was taken.", tone: "info" });
      return;
    }
    if (!sessionId) return;
    (async () => {
      try {
        const res = await fetch(`/api/checkout/verify/?session_id=${encodeURIComponent(sessionId)}`);
        const data = (await res.json().catch(() => ({}))) as { granted?: boolean };
        if (res.ok && data.granted) {
          toast({ title: "Payment confirmed", description: "Your plan is active." });
        } else {
          toast(STILL);
        }
      } catch {
        toast(STILL);
      }
      await queryClient.invalidateQueries();
      router.refresh();
    })();
    // Once per page load: window.location is read fresh above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
