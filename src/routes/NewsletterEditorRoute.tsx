import { lazy, Suspense } from "react";
import type { NewsletterScope } from "@/api/newsletters";
import { Spinner } from "@/components/ui/Spinner";

// Lazy-loaded because the editor pulls in TipTap and KaTeX - see LessonNoteEditorRoute.
const NewsletterEditorPage = lazy(() =>
  import("@/features/newsletters/NewsletterEditorPage").then((module) => ({
    default: module.NewsletterEditorPage,
  })),
);

export function NewsletterEditorRoute({ scope }: { scope: NewsletterScope }) {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Loading newsletter…
        </div>
      }
    >
      <NewsletterEditorPage scope={scope} />
    </Suspense>
  );
}
