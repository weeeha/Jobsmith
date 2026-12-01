import { z } from "zod";

const resolutionSchema = z.union([z.literal("mine"), z.literal("theirs"), z.object({ write: z.string().max(200_000) })]);

// What a carry action accepts from the client. A server action is a public
// endpoint, so the shape is checked rather than trusted.
export const carryInputSchema = z.object({
  fromVersion: z.number().int().positive(),
  ontoVersion: z.number().int().positive(),
  fromHash: z.string().min(1).max(200),
  ontoHash: z.string().min(1).max(200),
  choices: z.record(z.string().regex(/^\d+$/), resolutionSchema),
});
