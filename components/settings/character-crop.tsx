"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { startCharacterAction } from "@/app/(app)/settings/character/actions";
import { useAnnounce } from "@/components/live-announcer";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CROP_EXPORT_PX, CROP_MAX_ZOOM, PHOTO_MAX_BYTES, cropRect } from "@/lib/illustrate/crop";

const PREVIEW_PX = 480;

type Loaded = { image: HTMLImageElement; url: string };

function drawSquare(canvas: HTMLCanvasElement, loaded: Loaded, zoom: number, px: number, py: number, size: number) {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { sx, sy, side } = cropRect(loaded.image.naturalWidth, loaded.image.naturalHeight, zoom, px, py);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(loaded.image, sx, sy, side, side, 0, 0, size, size);
}

/**
 * Square crop in the browser before upload: pick a photo, move and zoom the
 * square on a canvas, and send it as a 1024 px PNG. The server checks the
 * type and size again; this only makes the upload small and head-sized.
 */
export function CharacterCrop() {
  const { refresh } = useRouter();
  const announce = useAnnounce();
  const baseId = React.useId();
  const fileRef = React.useRef<HTMLInputElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const dragRef = React.useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [loaded, setLoaded] = React.useState<Loaded | null>(null);
  const [zoom, setZoom] = React.useState(1);
  const [px, setPx] = React.useState(0.5);
  const [py, setPy] = React.useState(0.5);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (loaded && canvasRef.current) drawSquare(canvasRef.current, loaded, zoom, px, py, PREVIEW_PX);
  }, [loaded, zoom, px, py]);

  React.useEffect(() => {
    return () => {
      if (loaded) URL.revokeObjectURL(loaded.url);
    };
  }, [loaded]);

  function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    if (file.type !== "image/png" && file.type !== "image/jpeg") {
      setError("Upload a PNG or JPEG photo.");
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setError("That photo is over 8 MB. Pick a smaller one.");
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      setZoom(1);
      setPx(0.5);
      setPy(0.5);
      setLoaded({ image, url });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setError("That file could not be read as a photo.");
    };
    image.src = url;
  }

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY, px, py };
  }

  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const start = dragRef.current;
    if (!start || !loaded) return;
    const { naturalWidth: w, naturalHeight: h } = loaded.image;
    const { side } = cropRect(w, h, zoom, 0.5, 0.5);
    const shown = event.currentTarget.getBoundingClientRect().width;
    // Dragging the picture right moves the square left.
    const roomX = w - side;
    const roomY = h - side;
    const scale = side / shown;
    if (roomX > 0) setPx(Math.min(Math.max(start.px - ((event.clientX - start.x) * scale) / roomX, 0), 1));
    if (roomY > 0) setPy(Math.min(Math.max(start.py - ((event.clientY - start.y) * scale) / roomY, 0), 1));
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!loaded || busy) return;
    setBusy(true);
    setError(null);
    try {
      const canvas = document.createElement("canvas");
      drawSquare(canvas, loaded, zoom, px, py, CROP_EXPORT_PX);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("no blob");
      const formData = new FormData();
      formData.set("photo", new File([blob], "photo.png", { type: "image/png" }));
      const result = await startCharacterAction(formData);
      if (!result.ok) {
        setError(result.message);
        announce(result.message);
        return;
      }
      toast.success("Drawing started. It takes a few minutes.");
      announce("Drawing started.");
      setLoaded(null);
      refresh();
    } catch (caught) {
      console.error("character upload failed", caught);
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="character-crop">
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg"
        onChange={onFile}
        className="sr-only"
        aria-label="Photo file"
        tabIndex={-1}
      />
      {loaded ? (
        <div className="flex flex-col gap-4 sm:flex-row">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Your photo, cropped to a square. Drag to move it."
            className="aspect-square w-full max-w-72 touch-none cursor-grab rounded-lg border border-border bg-muted"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => (dragRef.current = null)}
            onPointerCancel={() => (dragRef.current = null)}
          />
          <div className="flex flex-1 flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${baseId}-zoom`}>Zoom</Label>
              <input
                id={`${baseId}-zoom`}
                type="range"
                min={1}
                max={CROP_MAX_ZOOM}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${baseId}-x`}>Left and right</Label>
              <input
                id={`${baseId}-x`}
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={px}
                onChange={(e) => setPx(Number(e.target.value))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${baseId}-y`}>Up and down</Label>
              <input
                id={`${baseId}-y`}
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={py}
                onChange={(e) => setPy(Number(e.target.value))}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? "Sending" : "Draw my character"}
              </Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setLoaded(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div>
          <Button type="button" onClick={() => fileRef.current?.click()}>
            Upload photo
          </Button>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
