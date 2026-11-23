import { z } from "zod";
import type { ToolDefinition } from "../registry";
import { listFeedForBridge } from "@/lib/bridge/feed";
import { FEED_LIMIT_DEFAULT, FEED_LIMIT_MAX, FEED_STATES } from "@/lib/bridge/wire";

const input = z.object({
  state: z.enum(FEED_STATES).default("new"),
  limit: z.number().int().min(1).max(FEED_LIMIT_MAX).default(FEED_LIMIT_DEFAULT),
});

const output = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      company: z.string(),
      role: z.string(),
      location: z.string().nullable(),
      work_mode: z.string().nullable(),
      fit_score: z.number().nullable(),
      state: z.string(),
      first_seen_at: z.string(),
      url: z.string(),
    }),
  ),
});

export const listFeedItems: ToolDefinition<typeof input, typeof output> = {
  name: "list_feed_items",
  title: "List feed items",
  description: "List roles found by the user's feed, newest first.",
  input,
  output,
  annotations: { readOnlyHint: true, openWorldHint: false },
  async handler(ctx, args) {
    const items = await listFeedForBridge(ctx.s, { state: args.state, limit: args.limit });
    return { ok: true, structured: { items } };
  },
};
