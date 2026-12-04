import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { CharacterCrop } from "@/components/settings/character-crop";
import { CharacterPanel, type SheetView } from "@/components/settings/character-panel";
import { expireCharacterPhoto } from "@/lib/illustrate/character";
import { CHARACTER_FAMILIES, STYLE_LABELS, isStalePending, type CharacterFamily } from "@/lib/illustrate/values";

// Four sheets can draw at once, each up to the image timeout, inside this
// page's own server actions (the Next 16 docs on page-level maxDuration).
export const maxDuration = 300;

const NOTES: Partial<Record<CharacterFamily, string>> = {
  card: "Also used for Editorial collage",
};

export default async function CharacterPage() {
  const user = await requireUser();
  const s = scopedFor(user.id);
  // A photo left unaccepted for over 7 days is deleted when this page loads.
  await expireCharacterPhoto(s, new Date());
  const rows = await Promise.all(CHARACTER_FAMILIES.map((family) => s.illustration.character.get(family)));
  const hasPhoto = (await s.illustration.photo.get()) !== null;
  const started = rows.some((row) => row !== null);
  const accepted = started && rows.every((row) => row?.accepted === true);

  const sheets: SheetView[] = CHARACTER_FAMILIES.map((family, index) => ({
    family,
    label: STYLE_LABELS[family],
    note: NOTES[family] ?? null,
    status: rows[index]?.status ?? null,
    startedAt: rows[index]?.startedAt.getTime() ?? null,
    stale: rows[index]?.status === "pending" && isStalePending(rows[index]!.startedAt, new Date()),
    version: rows[index]?.status === "done" ? rows[index]!.updatedAt.getTime() : null,
  }));

  return (
    <div className="flex max-w-4xl flex-col gap-6 p-6">
      <div className="flex flex-col gap-2">
        <Link href="/settings" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          Settings
        </Link>
        <h1 className="text-lg font-semibold">Your character</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Upload one photo of your face. Jobsmith draws you once in each style, and the job headers use those
          drawings. The photo goes to the image service only to make the drawings, and is deleted when you press
          Use these, or after 7 days.
        </p>
      </div>
      {started ? (
        <>
          {hasPhoto ? (
            <div className="flex items-center gap-3" data-testid="character-photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/settings/character/image?photo=1"
                alt="The photo you uploaded"
                className="size-16 rounded-lg border border-border object-cover"
              />
              <p className="text-sm text-muted-foreground">Your photo is kept until you press Use these, or for 7 days.</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="character-photo-gone">
              Your photo is deleted.
            </p>
          )}
          <CharacterPanel sheets={sheets} hasPhoto={hasPhoto} accepted={accepted} />
        </>
      ) : (
        <CharacterCrop />
      )}
    </div>
  );
}
