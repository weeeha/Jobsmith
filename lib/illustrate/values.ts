import {
  CHARACTER_FAMILIES,
  ILLUSTRATION_STATUSES,
  ILLUSTRATION_STYLE_KEYS,
} from "@/lib/db/schema/illustration";

export const ILLUSTRATION_STYLES = ILLUSTRATION_STYLE_KEYS;
export type IllustrationStyle = (typeof ILLUSTRATION_STYLES)[number];

export { CHARACTER_FAMILIES, ILLUSTRATION_STATUSES };
export type CharacterFamily = (typeof CHARACTER_FAMILIES)[number];
export type IllustrationStatus = (typeof ILLUSTRATION_STATUSES)[number];

export const DEFAULT_STYLE: IllustrationStyle = "card";

export const STYLE_LABELS: Record<IllustrationStyle, string> = {
  card: "Storybook card",
  comic: "Comic panel",
  gpt: "GPT generic",
  collage: "Editorial collage",
  surreal: "Surrealist",
};

// Which character sheet a style draws from.
export const STYLE_FAMILY: Record<IllustrationStyle, CharacterFamily> = {
  card: "card",
  collage: "card",
  comic: "comic",
  surreal: "surreal",
  gpt: "gpt",
};

export const SCENE_SCALES = ["solo", "small", "mid", "large", "huge"] as const;
export type SceneScale = (typeof SCENE_SCALES)[number];
