import { lazy, type ReactNode, Suspense } from "react";
import { Spinner } from "@/components/ui/Spinner";

// Lazy-loaded because the editors pull in TipTap and KaTeX - see LessonNoteEditorRoute.
const QuestionEditorPage = lazy(() =>
  import("@/features/mockExams/admin/QuestionEditorPage").then((module) => ({
    default: module.QuestionEditorPage,
  })),
);
const PassageEditorPage = lazy(() =>
  import("@/features/mockExams/admin/PassageEditorPage").then((module) => ({
    default: module.PassageEditorPage,
  })),
);
const MockEditorPage = lazy(() =>
  import("@/features/mockExams/admin/MockEditorPage").then((module) => ({
    default: module.MockEditorPage,
  })),
);

function EditorSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Loading editor…
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

export function MockExamQuestionRoute() {
  return (
    <EditorSuspense>
      <QuestionEditorPage />
    </EditorSuspense>
  );
}

export function MockExamPassageRoute() {
  return (
    <EditorSuspense>
      <PassageEditorPage />
    </EditorSuspense>
  );
}

export function MockExamMockRoute() {
  return (
    <EditorSuspense>
      <MockEditorPage />
    </EditorSuspense>
  );
}
