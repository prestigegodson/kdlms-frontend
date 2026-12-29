import { useEffect, useRef, useState } from "react";
import { LINK_PROTOCOLS } from "@/components/richText/richTextExtensions";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";

interface LinkDialogProps {
  /** The link being edited, or `""` for a new one. */
  initialHref: string;
  /** `null` removes the link. */
  onSubmit: (href: string | null) => void;
  onClose: () => void;
}

/** A typed address as a link: `school.com` becomes https, `head@school.com` becomes mailto. */
function toHref(address: string): string | null {
  const trimmed = address.trim();
  if (LINK_PROTOCOLS.test(trimmed)) return trimmed;
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(trimmed)) return `mailto:${trimmed}`;
  if (/^[^\s:/]+\.[^\s:/]+([/:?#]\S*)?$/.test(trimmed)) return `https://${trimmed}`;
  return null;
}

/** Adds, changes or removes a web or email link in a rich-text field. */
export function LinkDialog({ initialHref, onSubmit, onClose }: LinkDialogProps) {
  const [address, setAddress] = useState(initialHref);
  const [error, setError] = useState<string | undefined>(undefined);

  const inputRef = useRef<HTMLInputElement>(null);

  // Modal focuses its own panel as it opens, so the field takes focus a frame later.
  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  function submit() {
    const href = toHref(address);
    if (href === null) {
      setError("Enter a web address or an email address.");
      return;
    }
    onSubmit(href);
  }

  return (
    <Modal open onClose={onClose} title={initialHref ? "Edit link" : "Add link"}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          submit();
        }}
      >
        <FormField label="Web or email address" htmlFor="link-dialog-address" error={error}>
          <Input
            id="link-dialog-address"
            ref={inputRef}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="https://example.com"
          />
        </FormField>
        <div className="flex justify-end gap-2">
          {initialHref && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => onSubmit(null)}
              className="mr-auto"
            >
              Remove link
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">{initialHref ? "Save" : "Add link"}</Button>
        </div>
      </form>
    </Modal>
  );
}
