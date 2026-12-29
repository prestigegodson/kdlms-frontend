import { type FormEvent, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";

interface NameModalProps {
  title: string;
  initialName?: string;
  maxLength: number;
  onSave: (name: string) => Promise<unknown>;
  onSaved: () => void;
  onClose: () => void;
}

/** Adds or renames something that has only a name. */
export function NameModal({
  title,
  initialName = "",
  maxLength,
  onSave,
  onSaved,
  onClose,
}: NameModalProps) {
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(name.trim());
      onSaved();
    } catch (caught) {
      setError(getErrorMessage(caught, "Couldn't save the name."));
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={title} size="md">
      <form onSubmit={submit} className="space-y-4">
        <FormField label="Name" htmlFor="catalog-name">
          <Input
            id="catalog-name"
            required
            minLength={2}
            maxLength={maxLength}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>
        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
