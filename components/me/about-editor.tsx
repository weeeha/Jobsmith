"use client";

import * as React from "react";

import { EditBar, Field, SectionCard, useSectionForm } from "@/components/me/section-card";
import { ProposalCard, useFill } from "@/components/me/fill-review";
import { Textarea } from "@/components/ui/textarea";
import { isMeEmpty, ME_LIMITS, type MeDoc } from "@/lib/me/doc";

/** About as paragraphs: a blank line starts a new one. */
export function AboutView({ about }: { about: string }) {
  const paragraphs = about.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return (
    <div className="flex max-w-prose flex-col gap-2 leading-relaxed">
      {paragraphs.map((p, i) => (
        <p key={i} className="wrap-anywhere">{p}</p>
      ))}
    </div>
  );
}

export function AboutEditor({ me, onClose }: { me: MeDoc; onClose: (saved: boolean) => void }) {
  const [about, setAbout] = React.useState(me.about);
  const form = useSectionForm("about", onClose);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void form.submit({ about });
      }}
    >
      <Field label="About" error={form.fields.about} className="max-w-prose" hint={`Up to ${ME_LIMITS.about} characters. A blank line starts a new paragraph.`}>
        {(props) => <Textarea {...props} rows={6} value={about} onChange={(event) => setAbout(event.target.value)} />}
      </Field>
      <EditBar pending={form.pending} message={form.message} onCancel={() => onClose(false)} />
    </form>
  );
}

export function AboutCard({ me }: { me: MeDoc }) {
  const fill = useFill();
  if (fill.decisionOf("about") !== null) {
    return (
      <ProposalCard
        section="about"
        me={me}
        renderView={(proposed) => <AboutView about={proposed.about} />}
        renderEditor={(proposed, close) => <AboutEditor me={proposed} onClose={close} />}
      />
    );
  }
  return (
    <SectionCard
      title="About"
      isEmpty={isMeEmpty(me, "about")}
      emptyText="A few lines on what you do and what you want next."
      addLabel="Write About"
      view={<AboutView about={me.about} />}
      editor={({ close }) => <AboutEditor me={me} onClose={close} />}
    />
  );
}
