import { ASK_HOME } from "@/lib/early-data";
import { pageMetadata } from "@/lib/seo";
import { HomeClient } from "./home-client";

export const metadata = pageMetadata("home");

export default function HomePage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: ASK_HOME }} />
      <HomeClient />
    </>
  );
}
