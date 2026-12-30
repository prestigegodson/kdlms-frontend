import { examLogoUrl } from "@/api/publicMockExams";

const SIZE_CLASS = { sm: "h-6 w-6", md: "h-10 w-10" };

interface ExamLogoProps {
  examId: string;
  /** Shows nothing without one. */
  logoFileId?: string;
  size?: keyof typeof SIZE_CLASS;
  className?: string;
}

/** An exam's logo. Decorative, so always show the exam's name with it. */
export function ExamLogo({ examId, logoFileId, size = "md", className = "" }: ExamLogoProps) {
  if (!logoFileId) return null;
  return (
    <img
      src={examLogoUrl(examId, logoFileId)}
      alt=""
      loading="lazy"
      className={`logo-plate shrink-0 object-contain ${SIZE_CLASS[size]} ${className}`}
    />
  );
}
