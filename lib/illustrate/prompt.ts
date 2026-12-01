import type { Scene } from "./scene";
import {
  FRAME_BLOCK,
  SHEET_BLOCK,
  STYLE_BLOCKS,
  figureBlock,
  sanitizeSceneText,
} from "./styles";
import type { CharacterFamily, IllustrationStyle, SceneScale } from "./values";

const SCALE_WORDS: Record<SceneScale, string> = {
  solo: "one-person workshop",
  small: "small team",
  mid: "mid-size",
  large: "large",
  huge: "vast",
};

// Order is scene, figure, style, frame. Frame goes last so scene text cannot override it.
export function buildScenePrompt(
  scene: Scene,
  style: IllustrationStyle,
  hasSheet: boolean,
): string {
  const t = sanitizeSceneText;
  const sceneSentence = `Scene: ${t(scene.place)}. ${t(scene.metaphor)}. A world sized for a ${SCALE_WORDS[scene.scale]} company. Palette ${scene.palette.join(", ")}. Mood: ${t(scene.mood)}.`;
  return [
    sceneSentence,
    figureBlock(hasSheet, t(scene.outfit), t(scene.props)),
    STYLE_BLOCKS[style],
    FRAME_BLOCK,
  ].join(" ");
}

export function buildSheetPrompt(family: CharacterFamily): string {
  return `${SHEET_BLOCK} ${STYLE_BLOCKS[family]}`;
}
