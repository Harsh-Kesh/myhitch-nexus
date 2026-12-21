// The page itself runs in the browser, so its title and search description are set here.
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("commercial");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
