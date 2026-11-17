import { TriangleAlert } from "lucide-react";

/** Shown whenever the backend says it is serving dev fixtures. */
export default function FixtureBanner() {
  return (
    <div role="note" className="sticky top-0 z-40 border-b border-warn/40 bg-warn/10 backdrop-blur">
      <p className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2 text-sm font-semibold text-warn sm:px-6">
        <TriangleAlert aria-hidden className="h-4 w-4 shrink-0" />
        Demo fixtures — not real roles
      </p>
    </div>
  );
}
