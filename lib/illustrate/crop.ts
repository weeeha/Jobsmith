// Square crop geometry for the character photo, kept out of the component so
// it can be tested without a browser.
// Largest photo the server accepts; shared with the browser so both agree.
// Vercel rejects request bodies over about 4.5 MB, so 4 MB is the most that works there.
export const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
export const CROP_EXPORT_PX = 1024;
export const CROP_MAX_ZOOM = 4;

export type CropRect = { sx: number; sy: number; side: number };

/**
 * The square of the source image to draw. `zoom` 1 is the largest square that
 * fits; a higher zoom takes a smaller square. `px` and `py` (0 to 1) say where
 * inside the free room the square sits: 0 is left or top, 1 is right or
 * bottom.
 */
export function cropRect(width: number, height: number, zoom: number, px: number, py: number): CropRect {
  const z = Math.min(Math.max(zoom, 1), CROP_MAX_ZOOM);
  const side = Math.min(width, height) / z;
  const clamp = (v: number) => Math.min(Math.max(v, 0), 1);
  return { sx: (width - side) * clamp(px), sy: (height - side) * clamp(py), side };
}
