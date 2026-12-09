import { EmptyState } from "@/components/super-ai/empty-state";
import { MessageDialogTrigger } from "@/components/job/message-dialog";
import { MessageItem, type MessageView } from "@/components/job/message-item";
import { groupThreads } from "@/lib/messages/threads";
import type { MessageRow } from "@/lib/db/scoped";

// The Communications tab: a job's emails, LinkedIn messages and calls,
// grouped into threads, newest thread first. Messages arrive from the
// dialog here or from Claude through the bridge's add_message.
export function TabCommunications({
  opportunityId,
  messages,
  people,
  jobLabel,
}: {
  opportunityId: string;
  messages: MessageRow[];
  /** Names of the people on this job, offered in the dialog's Person field. */
  people: string[];
  /** "Role at Company", for the empty state's line on filing through Claude. */
  jobLabel: string;
}) {
  if (messages.length === 0) {
    return (
      <section aria-label="Communications" className="flex flex-col py-4">
        <EmptyState
          size="panel"
          title="No messages for this job yet."
          description={`To have Claude file one, open a chat connected to the Jobsmith bridge and ask it to file the email under ${jobLabel}.`}
          action={<MessageDialogTrigger opportunityId={opportunityId} people={people} jobLabel={jobLabel} />}
        />
      </section>
    );
  }

  const threads = groupThreads(messages.map(toView));

  return (
    <section aria-label="Communications" className="flex flex-col gap-4 py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <MessageDialogTrigger opportunityId={opportunityId} people={people} jobLabel={jobLabel} />
        <p className="text-xs text-muted-foreground">Claude files emails here when you ask it to, through the Jobsmith bridge.</p>
      </div>
      <div className="flex flex-col gap-6">
        {threads.map((thread, index) => {
          const headingId = `thread-${index}`;
          return (
            <article key={thread.key} aria-labelledby={headingId}>
              <header className="flex items-baseline gap-3 pb-2">
                <h2 id={headingId} className="min-w-0 flex-1 text-sm font-semibold break-words [overflow-wrap:anywhere]">
                  {thread.title}
                </h2>
                <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  {thread.messages.length === 1 ? "1 message" : `${thread.messages.length} messages`}
                </span>
              </header>
              <ol className="border-b border-border-hover">
                {thread.messages.map((message) => (
                  <MessageItem
                    key={message.id}
                    opportunityId={opportunityId}
                    message={message}
                    people={people}
                    jobLabel={jobLabel}
                  />
                ))}
              </ol>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function toView(row: MessageRow): MessageView {
  return {
    id: row.id,
    personId: row.personId,
    counterpart: row.counterpart,
    direction: row.direction,
    channel: row.channel,
    subject: row.subject,
    bodyMd: row.bodyMd,
    sentAt: row.sentAt,
    createdAt: row.createdAt,
    source: row.source,
    threadKey: row.threadKey,
  };
}
