// The page itself runs in the browser, so its title and search description are set here.
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("entertainment");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
