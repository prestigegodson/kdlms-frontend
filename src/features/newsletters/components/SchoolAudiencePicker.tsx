import type { AudiencePreview, NewsletterAudience } from "@/api/newsletters";
import { Switch } from "@/components/ui/Switch";
import { SCHOOL_GROUPS } from "../newsletterContent";
import { AudienceCount } from "./AudienceCount";
import { useAudiencePreview } from "./useAudiencePreview";

interface SchoolAudiencePickerProps {
  value: NewsletterAudience;
  onChange: (audience: NewsletterAudience) => void;
  /** Lets the editor show the count in its send confirmation. */
  onPreview?: (preview: AudiencePreview | null) => void;
  disabled?: boolean;
}

/** Which of the school's own people a newsletter goes to, with a live recipient count. */
export function SchoolAudiencePicker({
  value,
  onChange,
  onPreview,
  disabled,
}: SchoolAudiencePickerProps) {
  const count = useAudiencePreview("school", value, onPreview);
  const chosen = SCHOOL_GROUPS.filter((group) => value.schoolGroups.includes(group.value));

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        {SCHOOL_GROUPS.map((group) => (
          <Switch
            key={group.value}
            checked={value.schoolGroups.includes(group.value)}
            onChange={(checked) =>
              onChange({
                ...value,
                schoolGroups: checked
                  ? [...value.schoolGroups, group.value]
                  : value.schoolGroups.filter((existing) => existing !== group.value),
              })
            }
            label={group.label}
            hint={group.hint}
            disabled={disabled}
          />
        ))}
      </div>
      <AudienceCount
        state={count}
        parts={(preview) => [
          ...chosen.map(
            (group) =>
              `${group.label}: ${(preview.schoolGroups[group.value] ?? 0).toLocaleString()}`,
          ),
          preview.withoutEmail > 0 &&
            `${preview.withoutEmail.toLocaleString()} with no email, left out`,
        ]}
      />
    </div>
  );
}
