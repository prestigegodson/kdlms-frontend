import { type FormEvent, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { type CatalogItem, setExamLogo } from "@/api/teaching";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Modal } from "@/components/ui/Modal";

interface ExamLogoModalProps {
  exam: CatalogItem;
  onSaved: () => void;
  onClose: () => void;
}

/** Sets or removes the logo shown with an exam's mock exams and packages. */
export function ExamLogoModal({ exam, onSaved, onClose }: ExamLogoModalProps) {
  const [fileId, setFileId] = useState(exam.logoFileId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await setExamLogo(exam.id, fileId ?? null);
      onSaved();
    } catch (caught) {
      setError(getErrorMessage(caught, "Couldn't save the logo."));
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Logo for ${exam.name}`} size="md">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-700">
          Shown with this exam's mock exams and packages. It is optional.
        </p>
        <ImageUploadField
          label="Logo"
          fileId={fileId}
          onChange={setFileId}
          hint="a square image works best"
        />
        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={fileId === exam.logoFileId}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
