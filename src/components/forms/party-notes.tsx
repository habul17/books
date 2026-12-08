import { StickyNoteIcon } from "lucide-react";

/** The notes saved on a customer or vendor, shown under the picker so they are seen while billing. */
export function PartyNotes({ notes, label }: { notes: string | null | undefined; label: string }) {
  const text = notes?.trim();
  if (!text) return null;
  return (
    <div className="flex gap-2 rounded-md border px-3 py-2 text-sm" aria-label={label}>
      <StickyNoteIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <p className="break-words whitespace-pre-wrap">{text}</p>
    </div>
  );
}
