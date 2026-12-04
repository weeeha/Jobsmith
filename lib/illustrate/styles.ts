import type { IllustrationStyle } from "./values";

// Style text accepted in the 2026-11-30 comparison run, copied word for word.
export const STYLE_BLOCKS: Record<IllustrationStyle, string> = {
  gpt: "Style: polished glossy digital illustration in the typical ChatGPT image-generator look, soft gradients, smooth 3D-ish stylized shading like a modern animated film, warm cinematic lighting.",
  collage:
    "Style: expressive, abstract editorial art: bold gestural brush strokes and torn-paper collage shapes, the figure built from a few flat cut-paper shapes, objects reduced to geometric hints, limited palette, grainy risograph texture, lots of negative space, emotional rather than literal.",
  comic:
    "Style: bold comic book panel, thick confident ink outlines, flat cel colours with halftone dot shading, ligne claire clarity with modern graphic novel energy.",
  surreal:
    "Style: surrealist dreamscape painting in the spirit of Salvador Dali, vast plain under an enormous sky, long hard shadows, floating objects, impossible scale, smooth oil-paint finish, eerie calm, symbolic rather than literal. No clocks, no melting clocks.",
  card: "Style: whimsical storybook card illustration, flat digital gouache with fine grain texture, simple rounded shapes, bold saturated warm palette (coral, tangerine, mint, teal, butter yellow), soft gradients in the sky, one clear poetic idea, few elements, gentle and playful mood.",
};

// The accepted sheet text, made person-neutral because users are not all men.
export const SHEET_BLOCK =
  "Character design sheet of the person in the reference photo, redrawn completely in the style below: no photographic skin, no photo texture, the face built from the same simplified shapes as the rest of the image. Strong stylization, still recognisably them from their head shape, ears, facial hair and expression. Realistic adult proportions: head about one seventh of body height, not a caricature, not a bobblehead, not chibi. Three views side by side on a plain background: full body front, full body three-quarter, head and shoulders. Plain everyday clothes and plain sneakers. No text, no labels, no brand marks.";

export const FRAME_BLOCK =
  "Frame: very wide panorama, figure in the left third, calm empty area on the right, no text, no letters, no logos, no brand marks on clothes or shoes, fictional places, no real landmarks.";

const PROPORTION =
  "head about one seventh of body height, never enlarged, full body, about one third of the image height";

export function figureBlock(hasSheet: boolean, outfit: string, props: string): string {
  const wearing = `Wearing ${outfit}, with ${props}.`;
  if (hasSheet) {
    return `The designer is the character from the reference character sheet: draw them exactly as in the reference character sheet, same face, same style, ${PROPORTION}. ${wearing}`;
  }
  return `The designer is a friendly adult product designer with realistic adult proportions, ${PROPORTION}. ${wearing}`;
}

export const SCENE_TEXT_LIMIT = 160;

export function sanitizeSceneText(text: string): string {
  return text
    .replace(/["<>`]/g, "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, SCENE_TEXT_LIMIT);
}
