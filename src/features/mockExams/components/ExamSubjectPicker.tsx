import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import type { MyMockExamsExam } from "@/api/mockExams";
import { FormField } from "@/components/ui/FormField";
import { Select } from "@/components/ui/Select";

interface ExamSubjectPickerProps {
  /** At least one, each with at least one subject. */
  exams: MyMockExamsExam[];
  children: (examId: string, subjectId: string) => ReactNode;
}

/** Chooses one exam and subject and shows `children` for them. The choice lives in the URL. */
export function ExamSubjectPicker({ exams, children }: ExamSubjectPickerProps) {
  const [params, setParams] = useSearchParams();
  const exam = exams.find(({ id }) => id === params.get("exam")) ?? exams[0];
  const subject = exam.subjects.find(({ id }) => id === params.get("subject")) ?? exam.subjects[0];

  function choose(examId: string, subjectId: string) {
    const next = new URLSearchParams(params);
    next.set("exam", examId);
    next.set("subject", subjectId);
    setParams(next, { replace: true });
  }

  return (
    <div className="space-y-6">
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <FormField label="Exam" htmlFor="my-exam">
          <Select
            id="my-exam"
            value={exam.id}
            // Keeps the subject when the new exam has it too.
            onChange={(event) => choose(event.target.value, subject.id)}
          >
            {exams.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Subject" htmlFor="my-subject">
          <Select
            id="my-subject"
            value={subject.id}
            onChange={(event) => choose(exam.id, event.target.value)}
          >
            {exam.subjects.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      {children(exam.id, subject.id)}
    </div>
  );
}
