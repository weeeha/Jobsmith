"use client";

import * as React from "react";
import { useChat, type UseChatHelpers } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  getToolName,
  isTextUIPart,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type UIMessage,
} from "ai";
import { ArrowUp, LoaderCircle, SquarePen, Square, X } from "lucide-react";

import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type JobsmithChat = UseChatHelpers<UIMessage>;

/** One conversation per tab, kept while the user moves between pages. */
export function useJobsmithChat(): JobsmithChat {
  const transport = React.useMemo(() => new DefaultChatTransport({ api: "/api/chat" }), []);
  // Once every write the assistant asked for has an answer (Allow or Don't
  // allow), the thread goes back to the server so it can carry on.
  return useChat({ transport, sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses });
}

// What each tool line says while it runs and once it is done.
const TOOL_LINES: Record<string, [string, string]> = {
  list_jobs: ["Reading your jobs", "Read your jobs"],
  get_job: ["Reading the job", "Read the job"],
  get_job_context: ["Reading the job", "Read the job"],
  get_profile: ["Reading your profile", "Read your profile"],
  list_feed_items: ["Reading the feed", "Read the feed"],
  list_messages: ["Reading messages", "Read messages"],
  write_document: ["Writing a document", "Added a document version"],
  add_message: ["Filing a message", "Filed a message"],
};

const SUGGESTIONS_ANYWHERE = [
  "Which jobs need a next step this week?",
  "Where does my search stand?",
  "What's new in my feed?",
];

const SUGGESTIONS_ON_JOB = [
  "Summarize this job",
  "Where do I fit this role, and where not?",
  "What should I prepare for the next stage?",
];

/** The server answers a refusal (no credits, AI off) as JSON with a message. */
export function errorText(error: Error | undefined): string | null {
  if (!error) return null;
  try {
    const parsed = JSON.parse(error.message) as { message?: unknown };
    if (typeof parsed.message === "string") return parsed.message;
  } catch {
    // Not JSON: a network failure or the stream's own error line.
  }
  return "The assistant could not answer. Try again in a moment.";
}

export function isJobPage(pathname: string): boolean {
  return /^\/jobs\/[^/]+/.test(pathname);
}

type ToolPart = Parameters<typeof getToolName>[0];

function field(input: unknown, key: string): string | null {
  if (typeof input !== "object" || input === null) return null;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value : null;
}

/** What a write would add, in the user's words, from the tool's own input. */
export function writeSummary(name: string, input: unknown): { title: string; detail: string | null; body: string | null } {
  const job = field(input, "slug");
  const where = job ? ` to the job ${job}` : "";
  if (name === "add_message") {
    const direction = field(input, "direction") === "in" ? "received" : "sent";
    const channel = field(input, "channel") ?? "message";
    return {
      title: `File a ${direction} ${channel === "other" ? "message" : channel === "phone" ? "call note" : `${channel} message`}${where}?`,
      detail: field(input, "subject") ?? field(input, "person_name") ?? field(input, "person_email"),
      body: field(input, "body_md"),
    };
  }
  if (name === "write_document") {
    return {
      title: `Add a document version${where}?`,
      detail: field(input, "title") ?? field(input, "key"),
      body: field(input, "body_md"),
    };
  }
  return { title: `Let the assistant make this change${where}?`, detail: null, body: null };
}

/** True while a write waits for the user's Allow or Don't allow. */
export function awaitsDecision(messages: UIMessage[]): boolean {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant") return false;
  return last.parts.some((part) => isToolUIPart(part) && part.state === "approval-requested");
}

function WriteRequest({ part, onDecide }: { part: ToolPart; onDecide: (id: string, approved: boolean) => void }) {
  const { title, detail, body } = writeSummary(getToolName(part), part.input);
  const id = part.approval!.id;
  return (
    <div data-slot="chat-write-request" role="group" aria-label={title} className="flex flex-col gap-2 rounded-lg border bg-background p-3">
      <p className="text-sm font-medium text-foreground">{title}</p>
      {detail ? <p className="text-sm text-foreground">{detail}</p> : null}
      {body ? (
        <p className="max-h-32 overflow-y-auto rounded-md bg-muted px-2 py-1.5 text-xs whitespace-pre-wrap text-muted-foreground">{body}</p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={() => onDecide(id, true)}>
          Allow
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onDecide(id, false)}>
          Don&apos;t allow
        </Button>
      </div>
    </div>
  );
}

function ToolLine({ part, onDecide }: { part: ToolPart; onDecide: (id: string, approved: boolean) => void }) {
  const name = getToolName(part);
  const [running, done] = TOOL_LINES[name] ?? ["Looking something up", "Looked something up"];
  if (part.state === "approval-requested") return <WriteRequest part={part} onDecide={onDecide} />;
  const declined = part.state === "output-denied" || (part.state === "approval-responded" && !part.approval.approved);
  if (declined) {
    return (
      <p data-slot="chat-tool" className="text-xs text-muted-foreground">
        Not added. You did not allow it.
      </p>
    );
  }
  const failed = part.state === "output-error";
  const finished = part.state === "output-available";
  return (
    <p data-slot="chat-tool" className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {finished || failed ? null : <LoaderCircle aria-hidden className="size-3 animate-spin motion-reduce:animate-none" />}
      {failed ? `Could not finish: ${running.toLowerCase()}` : finished ? done : running}
    </p>
  );
}

function Turn({ message, onDecide }: { message: UIMessage; onDecide: (id: string, approved: boolean) => void }) {
  if (message.role === "user") {
    const text = message.parts.filter(isTextUIPart).map((p) => p.text).join("\n");
    return (
      <div data-slot="chat-turn" data-role="user" className="ms-8 self-end rounded-2xl bg-secondary px-3 py-2 text-sm whitespace-pre-wrap text-foreground">
        {text}
      </div>
    );
  }
  return (
    <div data-slot="chat-turn" data-role="assistant" className="flex flex-col gap-2 text-sm leading-relaxed text-foreground">
      {message.parts.map((part, index) => {
        if (isTextUIPart(part)) return part.text ? <Markdown key={index} source={part.text} headingBase={3} /> : null;
        if (isToolUIPart(part)) return <ToolLine key={index} part={part} onDecide={onDecide} />;
        return null;
      })}
    </div>
  );
}

export function ChatPanel({
  chat,
  pathname,
  onClose,
  inputRef: givenInputRef,
  className,
}: {
  chat: JobsmithChat;
  pathname: string;
  onClose: () => void;
  /** The message box, for a sheet that should open with focus in it. */
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  className?: string;
}) {
  const { messages, sendMessage, status, stop, error, setMessages, clearError, addToolApprovalResponse } = chat;
  const [input, setInput] = React.useState("");
  const busy = status === "submitted" || status === "streaming";
  const logRef = React.useRef<HTMLDivElement>(null);
  const ownInputRef = React.useRef<HTMLTextAreaElement>(null);
  const inputRef = givenInputRef ?? ownInputRef;
  const titleId = React.useId();

  // Keep the newest turn in view while it streams in.
  React.useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, status]);

  // A write the assistant asked for is answered with the buttons, not by
  // typing past it: a new message would leave the question hanging.
  const deciding = awaitsDecision(messages);

  const decide = (id: string, approved: boolean) => {
    void addToolApprovalResponse({ id, approved, options: { body: { page: pathname } } });
  };

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy || deciding) return;
    if (error) clearError();
    void sendMessage({ text: trimmed }, { body: { page: pathname } });
    setInput("");
  };

  const startOver = () => {
    if (busy) void stop();
    setMessages([]);
    clearError();
    inputRef.current?.focus();
  };

  const suggestions = isJobPage(pathname) ? SUGGESTIONS_ON_JOB : SUGGESTIONS_ANYWHERE;
  const waiting = status === "submitted" || (status === "streaming" && messages[messages.length - 1]?.role === "user");
  const problem = errorText(error);

  return (
    <section aria-labelledby={titleId} data-slot="chat-panel" className={cn("flex min-h-0 flex-col bg-card", className)}>
      <header className="flex h-12 shrink-0 items-center gap-1 border-b px-3">
        <h2 id={titleId} className="flex-1 text-sm font-medium">
          Assistant
        </h2>
        <Button type="button" variant="ghost" size="icon" aria-label="New chat" onClick={startOver} disabled={messages.length === 0}>
          <SquarePen aria-hidden />
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Close assistant" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </header>

      <div ref={logRef} role="log" aria-live="polite" aria-busy={busy} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col justify-end gap-3">
            <p className="text-sm text-muted-foreground">
              Ask about your jobs, your feed or the page you are on. It reads your data and can add a document version or file a message, and asks you first each time. It never sends, deletes or moves anything.
            </p>
            <div className="flex flex-col items-start gap-2">
              {suggestions.map((s) => (
                <Button key={s} type="button" variant="outline" size="sm" className="h-auto min-h-8 py-1.5 text-left whitespace-normal" onClick={() => send(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => <Turn key={m.id} message={m} onDecide={decide} />)
        )}
        {waiting ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <LoaderCircle aria-hidden className="size-3 animate-spin motion-reduce:animate-none" />
            Thinking
          </p>
        ) : null}
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
      </div>

      <form
        className="shrink-0 border-t p-3"
        onSubmit={(event) => {
          event.preventDefault();
          send(input);
        }}
      >
        <div className="relative">
          <Textarea
            ref={inputRef}
            aria-label="Message the assistant"
            placeholder={deciding ? "Answer the question above first" : "Ask about your search"}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send(input);
              }
            }}
            rows={2}
            className="max-h-40 min-h-16 resize-none pe-11"
          />
          {busy ? (
            <Button type="button" size="icon" aria-label="Stop" className="absolute end-2 bottom-2" onClick={() => void stop()}>
              <Square aria-hidden className="size-3 fill-current" />
            </Button>
          ) : (
            <Button type="submit" size="icon" aria-label="Send" className="absolute end-2 bottom-2" disabled={!input.trim() || deciding}>
              <ArrowUp aria-hidden />
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
