import { useEffect, useEffectEvent, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { compressImage, loadImage } from "@/utils/compressImage";
import { IMAGE_MAX_EDGE, IMAGE_TARGET_BYTES, type ImportedPage } from "./importPdf";

interface ImportImagesDialogProps {
  files: File[];
  /** How many more pages the board can take. */
  room: number;
  onAdd: (pages: ImportedPage[]) => void;
  onClose: () => void;
}

/** Turns each image into a page. Closes by itself unless something couldn't be added. */
export function ImportImagesDialog({ files, room, onAdd, onClose }: ImportImagesDialogProps) {
  const [ready, setReady] = useState(0);
  const [problems, setProblems] = useState<string[]>([]);
  // `room` shrinks once the pages are added; the count shown shouldn't.
  const [total] = useState(Math.min(files.length, room));

  const finish = useEffectEvent((pages: ImportedPage[], found: string[]) => {
    if (pages.length > 0) onAdd(pages);
    if (found.length > 0) setProblems(found);
    else onClose();
  });

  useEffect(() => {
    let closed = false;
    async function load() {
      const pages: ImportedPage[] = [];
      const found: string[] = [];
      if (files.length > total) {
        found.push(`Only the first ${total} of ${files.length} images fit on this board.`);
      }
      // One at a time, to keep memory low.
      for (const file of files.slice(0, total)) {
        try {
          const image = await compressImage(file, {
            maxEdge: IMAGE_MAX_EDGE,
            targetBytes: IMAGE_TARGET_BYTES,
            bestEffort: true,
          });
          const { width, height } = await loadImage(image);
          pages.push({ image, aspect: height / width });
        } catch {
          found.push(`"${file.name}" couldn't be opened. Try a JPEG or PNG image.`);
        }
        if (closed) return;
        setReady((count) => count + 1);
      }
      finish(pages, found);
    }
    void load();
    return () => {
      closed = true;
      setReady(0);
    };
  }, [files, total]);

  return (
    <Modal open onClose={onClose} title="Add images" size="md">
      {problems.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-slate-600">
          <Spinner /> Adding {Math.min(ready + 1, total)} of {total}…
        </p>
      ) : (
        <Alert variant="warning">
          {problems.map((problem, index) => (
            <p key={index}>{problem}</p>
          ))}
        </Alert>
      )}
      <div className="mt-4 flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          {problems.length === 0 ? "Cancel" : "Close"}
        </Button>
      </div>
    </Modal>
  );
}
