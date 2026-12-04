"use client";

import * as React from "react";

import { FloatPanel, FloatPanelBody, FloatPanelHeader, FloatPanelNav } from "@/components/float-panel";
import { PERSON_AVATAR_SIZES, PersonAvatar, type PersonAvatarSize } from "@/components/person-avatar";
import { Button, buttonVariants } from "@/components/ui/button";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "jobs", label: "Jobs", count: 3 },
  { id: "people", label: "People", count: 2 },
  { id: "notes", label: "Notes", attention: true },
];

const AVATAR_SIZES = Object.keys(PERSON_AVATAR_SIZES) as PersonAvatarSize[];

export function PrimitivesDemo() {
  const [open, setOpen] = React.useState<"plain" | "nav" | null>(null);
  const [section, setSection] = React.useState("overview");
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-10 p-6 text-sm">
      <h1 className="text-xl font-semibold">Primitives</h1>

      <section aria-labelledby="demo-panel" className="flex flex-col gap-3">
        <h2 id="demo-panel" className="text-base font-semibold">Floating panel</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setOpen("plain")}>Open a job panel</Button>
          <Button variant="outline" onClick={() => setOpen("nav")}>Open a panel with sections</Button>
        </div>
      </section>

      <section aria-labelledby="demo-avatars" className="flex flex-col gap-3">
        <h2 id="demo-avatars" className="text-base font-semibold">Person avatar</h2>
        <div className="flex flex-col gap-3">
          {[
            { name: "Mira Hahn", src: "/icons/icon-192.png", note: "with a photo" },
            { name: "Tomas Okafor", src: null, note: "initials" },
            { name: "Priya", src: "/no-such-photo.jpg", note: "broken photo, one initial" },
          ].map((p) => (
            <div key={p.name} className="flex items-center gap-3">
              {AVATAR_SIZES.map((size) => (
                <PersonAvatar key={size} name={p.name} src={p.src} size={size} />
              ))}
              <span className="text-muted-foreground">
                {p.name}, {p.note}
              </span>
            </div>
          ))}
        </div>
      </section>

      <FloatPanel open={open === "plain"} onOpenChange={(next) => setOpen(next ? "plain" : null)} labelledBy="demo-job-title">
        <FloatPanelHeader
          backLabel="Back to the feed"
          label="Job 2 of 7"
          closeLabel="Close the job"
          actions={
            <a
              href="https://example.com/jobs"
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              Open original
            </a>
          }
        />
        <FloatPanelBody id="demo-job-body" label="Job details">
          <div className="flex max-w-prose flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 id="demo-job-title" className="text-xl font-semibold">Lead Product Designer, Fleet</h2>
              <p className="font-medium">Acme Robotics</p>
            </div>
            {/* unslop-waive LAY-4 · the three tiles are the draft's Pay, Work mode and Posted facts from the Feed job panel · shown on this dev page to try the new white well */}
            <div className="grid grid-cols-3 gap-2">
              {["Pay", "Work mode", "Posted"].map((label) => (
                <div key={label} className="well p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-0.5 font-medium">Not listed</p>
                </div>
              ))}
            </div>
            {Array.from({ length: 12 }, (_, i) => (
              <p key={i} className="leading-relaxed">
                Paragraph {i + 1} of the posting, long enough to scroll the panel body while the page behind it stays put.
              </p>
            ))}
            <Button className="self-start">Add to board</Button>
          </div>
        </FloatPanelBody>
      </FloatPanel>

      <FloatPanel open={open === "nav"} onOpenChange={(next) => setOpen(next ? "nav" : null)} labelledBy="demo-company-title">
        <FloatPanelHeader backLabel="Back to the list" label="Company" />
        <FloatPanelBody
          id="demo-company-body"
          label={current.label}
          nav={
            <FloatPanelNav
              label="Company sections"
              controls="demo-company-body"
              items={SECTIONS}
              current={section}
              onSelect={setSection}
            />
          }
        >
          <div className="flex flex-col gap-4">
            <h2 id="demo-company-title" className="text-xl font-semibold">Northwind Labs</h2>
            <h3 className="text-base font-semibold">{current.label}</h3>
            <div className="flex items-center gap-3">
              <PersonAvatar name="Mira Hahn" />
              <span>Mira Hahn, Head of Design</span>
            </div>
          </div>
        </FloatPanelBody>
      </FloatPanel>
    </main>
  );
}
