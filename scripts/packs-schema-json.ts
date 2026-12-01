import { writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { packSchema } from "../lib/packs/schema";

// The editor schema for pack files: generated from the Zod schema so the two cannot drift.
writeFileSync(
  path.resolve(process.cwd(), "packs/schema.json"),
  `${JSON.stringify(z.toJSONSchema(packSchema, { io: "input" }), null, 2)}\n`,
);
