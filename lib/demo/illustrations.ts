// Pre-made illustrations for demo accounts. The public instance runs no image
// driver, so the demo shows the feature from two fixed images instead.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Scoped } from "@/lib/db/scoped";
import type { Scene } from "@/lib/illustrate/scene";

export const DEMO_ILLUSTRATION_MODEL_ID = "demo-premade";

// What robotics-card.webp shows: a designer sketching on the palm of a giant
// friendly robot, on a grassy hill at dawn, small wheeled robots in the grass.
export const ROBOTICS_DEMO_SCENE: Scene = {
  place: "A grassy hill at dawn with a giant friendly robot resting its palm on the slope",
  metaphor: "Sketching the next small helper on the open hand of a gentle machine",
  scale: "small",
  palette: ["#f28c28", "#8fd9b6", "#3a3d42"],
  mood: "calm, curious, hopeful",
  outfit: "Soft sweater and sturdy trousers, sleeves rolled up",
  props: "A sketchbook and a pencil, small wheeled robots rolling through the grass",
};

type DemoSet = { company: string; images: Record<"card" | "comic", string>; scene: Scene };

const SETS: DemoSet[] = [
  {
    company: "Acme Robotics",
    images: { card: "robotics-card.webp", comic: "robotics-comic.webp" },
    scene: ROBOTICS_DEMO_SCENE,
  },
];

const IMAGE_DIR = path.join(process.cwd(), "public", "demo", "illustrations");

/**
 * Gives the matching seeded jobs done card and comic rows. Rows are written
 * with `insertDone`, not claimed, so no run is recorded against the cap.
 * Jobs at other companies get nothing and show the fallback band.
 */
export async function seedDemoIllustrations(s: Scoped, now = new Date()) {
  const board = await s.opportunity.listBoard();
  for (const set of SETS) {
    const jobs = board.filter((card) => card.companyName === set.company);
    if (jobs.length === 0) continue;
    const bytes = {
      card: new Uint8Array(await readFile(path.join(IMAGE_DIR, set.images.card))),
      comic: new Uint8Array(await readFile(path.join(IMAGE_DIR, set.images.comic))),
    };
    for (const job of jobs) {
      for (const style of ["card", "comic"] as const) {
        await s.illustration.insertDone(job.id, style, set.scene, bytes[style], DEMO_ILLUSTRATION_MODEL_ID, now);
      }
    }
  }
}
