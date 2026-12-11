import { tool, type ToolSet } from "ai";
import type { ToolContext, ToolDefinition, ToolOutcome } from "@/lib/mcp/registry";
import { TOOLS } from "@/lib/mcp/tools";
import { internalFailure } from "@/lib/mcp/errors";
import { logBridgeError } from "@/lib/bridge/log";

// What a tool hands back to the model: the structured result, the text, or
// the failure as a plain error the model can read and explain.
export function toolResultFor(outcome: ToolOutcome): unknown {
  if (!outcome.ok) return { error: outcome.code, message: outcome.message };
  if (outcome.structured !== undefined) return outcome.structured;
  if (outcome.text !== undefined) return { text: outcome.text };
  return { ok: true };
}

// The chat panel uses the same tools as the MCP endpoint, run in process for
// the signed-in user. They share the Bridge Two limits: no tool deletes,
// marks a document sent or moves a stage.
export function chatTools(ctx: ToolContext, definitions: readonly ToolDefinition[] = TOOLS): ToolSet {
  const set: ToolSet = {};
  for (const definition of definitions) {
    set[definition.name] = tool({
      description: definition.description,
      inputSchema: definition.input,
      async execute(args: unknown) {
        let outcome: ToolOutcome;
        try {
          outcome = await definition.handler(ctx, args as never);
        } catch (error) {
          logBridgeError(ctx.requestId, error);
          outcome = internalFailure(ctx.requestId);
        }
        return toolResultFor(outcome);
      },
    });
  }
  return set;
}

// Every tool that changes anything waits for the user's own click in the
// panel. Tools read outside text (job posts, feed items, filed messages), and
// that text can be written to steer the model, so the model asking for a write
// is not the user asking for it. The list comes from each tool's annotations:
// a new write tool is held back without anyone remembering to add it here.
export function chatToolApproval(definitions: readonly ToolDefinition[] = TOOLS): Record<string, "user-approval"> {
  const held: Record<string, "user-approval"> = {};
  for (const definition of definitions) {
    if (!definition.annotations.readOnlyHint) held[definition.name] = "user-approval";
  }
  return held;
}
