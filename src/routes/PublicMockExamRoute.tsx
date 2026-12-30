import { lazy, Suspense } from "react";
import { useParams } from "react-router";
import { Spinner } from "@/components/ui/Spinner";

const PublicMockExamPage = lazy(() =>
  import("@/features/mockExams/public/PublicMockExamPage").then((module) => ({
    default: module.PublicMockExamPage,
  })),
);

/** One mock exam, open to anyone. Lazy-loaded because the quiz player pulls in KaTeX. */
export function PublicMockExamRoute() {
  const { mockId = "" } = useParams<{ mockId: string }>();
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center gap-2 text-sm text-slate-500">
          <Spinner /> Loading mock exam…
        </div>
      }
    >
      <PublicMockExamPage key={mockId} mockId={mockId} />
    </Suspense>
  );
}
