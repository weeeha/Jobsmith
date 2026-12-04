import type { ToolDefinition } from "../registry";
import { listJobs } from "./list-jobs";
import { getJob } from "./get-job";
import { getJobContext } from "./get-job-context";
import { getProfile } from "./get-profile";
import { writeDocument } from "./write-document";
import { listFeedItems } from "./list-feed-items";
import { listMessages } from "./list-messages";
import { addMessageTool } from "./add-message";

// Tasks 7, 8, 11 and 24 add one entry per tool module.
export const TOOLS: ToolDefinition[] = [listJobs, getJob, getJobContext, getProfile, writeDocument, listFeedItems, listMessages, addMessageTool] as unknown as ToolDefinition[];
