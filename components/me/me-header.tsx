"use client";

import * as React from "react";
import { Link2, MapPin, UserRound } from "lucide-react";

import { HeaderEditor } from "@/components/me/header-editor";
import { FillButton } from "@/components/me/fill-review";
import { Button } from "@/components/ui/button";
import { initials } from "@/lib/initials";
import type { MeDoc } from "@/lib/me/doc";
import { isMeEmpty } from "@/lib/me/doc";
import { cn } from "@/lib/utils";

/**
 * The top of the page: avatar, name, headline, location and links, with Edit header and Fill
 * from resume. The name is the Me name, or the account's until one is saved; with neither
 * (an account named by its email) it reads "Your name", and the email shows nowhere.
 */
export function MeHeader({ me, name, headline, showFill }: { me: MeDoc; name: string; headline: string | null; showFill: boolean }) {
  const [editing, setEditing] = React.useState(false);
  const bare = isMeEmpty(me, "header");
  const mark = initials(name);
  const close = React.useCallback(() => setEditing(false), []);

  return (
    <>
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3 md:gap-4">
        <span aria-hidden="true" className="grid size-14 flex-none place-items-center rounded-full bg-muted text-xl font-semibold text-foreground">
          {mark ? mark : <UserRound className="size-5 text-muted-foreground" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className={cn("text-xl leading-7 font-semibold wrap-anywhere", !name && "text-muted-foreground")}>{name || "Your name"}</h1>
          {headline ? <p className="wrap-anywhere">{headline}</p> : null}
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
            {bare ? (
              <span>No location or links yet.</span>
            ) : (
              <>
                {me.location ? (
                  <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 wrap-anywhere">
                    <MapPin className="size-4 flex-none" aria-hidden="true" />
                    {me.location}
                  </span>
                ) : null}
                {me.links.map((l) => (
                  <a
                    key={l.id}
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-w-0 max-w-full items-center gap-1.5 underline decoration-border-hover underline-offset-3 wrap-anywhere hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Link2 className="size-4 flex-none" aria-hidden="true" />
                    {l.label}
                  </a>
                ))}
              </>
            )}
          </p>
        </div>
        </div>
        {editing ? null : (
          <div className="flex gap-2 md:flex-none">
            {showFill ? <FillButton className="max-md:flex-1" /> : null}
            {bare ? (
              <Button variant="outline" className="max-md:h-10 max-md:flex-1" onClick={() => setEditing(true)}>
                <MapPin data-icon="inline-start" aria-hidden="true" />
                Add location and links
              </Button>
            ) : (
              <Button variant="ghost" className="max-md:h-10 max-md:flex-1" onClick={() => setEditing(true)}>
                Edit header
              </Button>
            )}
          </div>
        )}
      </div>
      {editing ? <HeaderEditor me={me} placeholder={name || "Your name"} headline={headline ?? ""} onClose={close} /> : null}
    </>
  );
}
