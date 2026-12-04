// Pre-made illustrations for demo accounts. The public instance runs no image
// driver, so the demo shows the feature from two fixed images instead.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Scoped } from "@/lib/db/scoped";
import type { Scene } from "@/lib/illustrate/scene";

export const DEMO_ILLUSTRATION_MODEL_ID = "demo-premade";

// What each image shows, so the alt text built from the scene is true.
export const ROBOTICS_DEMO_SCENES: Record<"card" | "comic", Scene> = {
  // A designer sitting cross-legged on the open palm of a large friendly
  // orange-and-mint robot on a grassy hill at dawn, sketching in a notebook,
  // small wheeled robots in the grass and flowers.
  card: {
    place: "A grassy hill at dawn with a giant friendly robot resting its palm on the slope",
    metaphor: "Sketching the next small helper on the open hand of a gentle machine",
    scale: "small",
    palette: ["#f28c28", "#8fd9b6", "#3a3d42"],
    mood: "calm, curious, hopeful",
    outfit: "Soft sweater and sturdy trousers, sleeves rolled up",
    props: "A notebook and a pencil, small wheeled robots rolling through the grass and flowers",
  },
  // A designer in an orange work apron holding a tablet with a wheeled-robot
  // wireframe, in a garage workshop with tools on the wall, an open roller
  // door onto an orange sunset, two small wheeled robots on the floor.
  comic: {
    place: "A garage workshop with tools on the wall and a roller door open onto an orange sunset",
    metaphor: "Holding up the wireframe of the robot that is rolling past",
    scale: "small",
    palette: ["#f28c28", "#8fd9b6", "#3a3d42"],
    mood: "focused, warm, playful",
    outfit: "Orange work apron over a plain shirt",
    props: "A tablet showing a wireframe of a wheeled robot, two small wheeled robots on the floor",
  },
};

type DemoSet = { company: string; images: Record<"card" | "comic", string>; scenes: Record<"card" | "comic", Scene> };

const SETS: DemoSet[] = [
  {
    company: "Acme Robotics",
    images: { card: "robotics-card.webp", comic: "robotics-comic.webp" },
    scenes: ROBOTICS_DEMO_SCENES,
  },
];

export type DemoSeedOptions = { now?: Date; imageDir?: string };

// The default path is written out in full so the build traces only this
// folder. A path built from a variable made Turbopack trace the whole project
// into the server bundle. imageDir is for tests and is left out of tracing.
async function readImage(file: string, imageDir: string | undefined): Promise<Uint8Array> {
  const bytes =
    imageDir === undefined
      ? await readFile(path.join(process.cwd(), "public", "demo", "illustrations", file))
      : await readFile(/*turbopackIgnore: true*/ path.join(imageDir, file));
  return new Uint8Array(bytes);
}

/**
 * Gives the matching seeded jobs done card and comic rows. Rows are written
 * with `insertDone`, not claimed, so no run is recorded against the cap.
 * Jobs at other companies get nothing and show the fallback band.
 */
export async function seedDemoIllustrations(s: Scoped, { now = new Date(), imageDir }: DemoSeedOptions = {}) {
  const board = await s.opportunity.listBoard();
  for (const set of SETS) {
    const jobs = board.filter((card) => card.companyName === set.company);
    if (jobs.length === 0) continue;
    const bytes = {
      card: await readImage(set.images.card, imageDir),
      comic: await readImage(set.images.comic, imageDir),
    };
    for (const job of jobs) {
      for (const style of ["card", "comic"] as const) {
        await s.illustration.insertDone(job.id, style, set.scenes[style], bytes[style], DEMO_ILLUSTRATION_MODEL_ID, now);
      }
    }
  }
}

/**
 * The demo is worth more than its pictures: a missing or unreadable image
 * file is logged (error name only) and seeding stops, and the jobs show the
 * fallback band. Rows are written per job only after both files are read, so
 * a read failure leaves no illustration rows behind.
 */
export async function seedDemoIllustrationsSafely(s: Scoped, options: DemoSeedOptions = {}) {
  try {
    await seedDemoIllustrations(s, options);
  } catch (error) {
    console.error("demo illustrations skipped", error instanceof Error ? error.name : "unknown");
  }
}
