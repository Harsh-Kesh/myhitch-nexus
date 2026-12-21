import { pageMetadata } from "@/lib/seo";
import { CreatorsClient } from "./creators-client";

export const metadata = pageMetadata("creators");

export default function CreatorsPage() {
  return <CreatorsClient />;
}
