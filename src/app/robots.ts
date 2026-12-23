import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/utils";

// dev. and pre. hold copies of the site. If search engines listed them they would compete with
// the real one, so only the real address may be listed.
const LIVE_HOSTS = ["myhitchnexus.com.au", "www.myhitchnexus.com.au"];

export default function robots(): MetadataRoute.Robots {
  if (!LIVE_HOSTS.includes(new URL(SITE_URL).hostname)) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/account/", "/admin/", "/api/", "/auth/", "/business/", "/studio/", "/switch-profile/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
