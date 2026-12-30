import { FormField } from "@/components/ui/FormField";
import { Textarea } from "@/components/ui/Textarea";

/** A gap's accepted answers, one per line. */
export function AcceptedAnswersField({
  id,
  label,
  answers,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  answers: string[];
  onChange: (answers: string[]) => void;
  disabled: boolean;
}) {
  return (
    <FormField label={label} htmlFor={id} description="One accepted answer per line.">
      <Textarea
        id={id}
        aria-describedby={`${id}-description`}
        rows={Math.max(1, answers.length)}
        value={answers.join("\n")}
        onChange={(event) => onChange(event.target.value.split("\n"))}
        disabled={disabled}
      />
    </FormField>
  );
}
