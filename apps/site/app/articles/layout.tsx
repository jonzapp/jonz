import type { ReactNode } from "react";

import { Shell } from "@/components/shell";

/** The articles, in English as every article is written, whatever the browser's language. */
export default function ArticlesLayout({ children }: { children: ReactNode }) {
  return <Shell lang="en">{children}</Shell>;
}
