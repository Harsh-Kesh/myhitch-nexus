import { pageMetadata } from "@/lib/seo";
import { HomeClient } from "./home-client";

export const metadata = pageMetadata("home");

export default function HomePage() {
  return <HomeClient />;
}
