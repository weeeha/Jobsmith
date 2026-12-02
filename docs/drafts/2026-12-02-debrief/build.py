"""Writes the static Debrief draft pages from shared pieces.

Draft only, fictional data (Northwind Labs, Ines Varga). Run from this folder:
    python3 build.py
then serve the folder: python3 -m http.server 8801 --bind 127.0.0.1
"""
from pathlib import Path

HERE = Path(__file__).parent

I = {
    "search": '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    "bell": '<path d="M10.27 21a2 2 0 0 0 3.46 0"/><path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33"/>',
    "home": '<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>',
    "board": '<path d="M6 5v11M12 5v6M18 5v14"/>',
    "reports": '<path d="M4 4v15a1 1 0 0 0 1 1h15M8 16v-3M12.5 16V8M17 16v-6"/>',
    "company": '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M9 8h1.5M13.5 8H15M9 12h1.5M13.5 12H15M10.5 20.5V17h3v3.5"/>',
    "feed": '<path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14"/><circle cx="5.5" cy="18.5" r="1"/>',
    "library": '<path d="M5 4v16M9 8v12M13 6v14M16.5 7l3.5 13"/>',
    "prefs": '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>',
    "pin": '<path d="M20 10c0 5-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    "dots": '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
    "hdots": '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    "check": '<path d="M20 6 9 17l-5-5"/>',
    "circle": '<circle cx="12" cy="12" r="8"/>',
    "chevr": '<path d="m9 6 6 6-6 6"/>',
    "plus": '<path d="M5 12h14M12 5v14"/>',
    "x": '<path d="M18 6 6 18M6 6l12 12"/>',
    "back": '<path d="m12 19-7-7 7-7M19 12H5"/>',
    "alert": '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
    "help": '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
    "file": '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h6M9 13h6M9 17h6"/>',
    "trash": '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
}


def icon(name, cls="icon"):
    return f'<svg class="{cls}" viewBox="0 0 24 24" aria-hidden="true">{I[name]}</svg>'


SCREENS = [
    ("index.html", "Prep tab"),
    ("index.html?sheet=1", "Stage sheet"),
    ("new.html", "Quick form"),
    ("new.html?empty=1", "Form, empty"),
    ("review.html", "Review"),
    ("review-pasted.html", "Pasted, no stage"),
    ("review-empty.html", "No suggestions"),
    ("applied.html", "Applied"),
    ("applied.html?skipped=1", "Applied, one skipped"),
    ("prep-after.html", "Prep after Apply"),
    ("phone.html", "Phone"),
]


NOTE_END = "<!--/draftnote-->"


def draftnote(text):
    """The strip above the mock. page() lifts it out of the body, so it is never inside the design."""
    links = "".join(f'<a data-page-link="{f}" data-mark>{label}</a>' for f, label in SCREENS)
    return f'''<aside class="draftbar" aria-label="About this draft">
  <p><strong>Draft</strong>{text}</p>
  <div class="seg"><a data-theme-link="light">Light</a><a data-theme-link="dark">Dark</a></div>
  <nav aria-label="Draft screens">{links}</nav>
</aside>{NOTE_END}'''


JOB = "Design Lead, Northwind Labs"
DOC_END = "\n        </div>\n      </div>"


def sheethead(here=None, acts=""):
    """The row at the top of the sheet: breadcrumb on the left, this page's actions on the right. On a phone it is a back link."""
    sep = icon("chevr", "icon sep")
    items = ["<li><span>Board</span></li>"]  # no Board page in this draft, so not a link
    back, cls = "", "sheethead no-back"
    if here:
        items.append(f'<li>{sep}<a data-page-link="index.html">{JOB}</a></li>')
        items.append(f'<li aria-current="page">{sep}<span>{here}</span></li>')
        back, cls = f'<a class="back" data-page-link="index.html">{icon("back")}{JOB}</a>', "sheethead"
    else:
        items.append(f'<li aria-current="page">{sep}<span>{JOB}</span></li>')
    acts_html = f'<div class="acts">{acts}</div>' if acts else ""
    return f'<header class="{cls}"><nav class="crumbs" aria-label="Breadcrumb"><ol>{"".join(items)}</ol></nav>{back}{acts_html}</header>'


def page(title, body, dialogs="", body_attrs="", here=None, acts=""):
    note, sep, rest = body.partition(NOTE_END)
    if not sep:
        note, rest = "", body
    body = rest.lstrip("\n")
    rail = "".join(
        f'<a aria-label="{label}"{" aria-current=\"page\"" if label == "Board" else ""}>{icon(i, "icon lg")}</a>'
        for i, label in [("search", "Search"), ("home", "Home"), ("board", "Board"), ("reports", "Reports"),
                         ("company", "Companies"), ("feed", "Feed"), ("library", "Library"), ("prefs", "Preferences")]
    )
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Draft: {title}</title>
<script src="draft.js"></script>
<link rel="stylesheet" href="draft.css">
</head>
<body{body_attrs}>
{note}
<div class="shell">
  <div class="topbar">
    <span>Jobsmith</span>
    <div>
      <span class="btn ghost icon-only" aria-hidden="true">{icon("search", "icon lg")}</span>
      <span class="btn ghost icon-only" aria-hidden="true">{icon("bell", "icon lg")}</span>
    </div>
  </div>
  <nav class="rail" aria-label="Main">
    <span class="mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24"><rect x="6" y="2" width="12" height="3.5" rx="1" fill="var(--mark)"/><path d="M15.5 8v8.5a4 4 0 0 1-8 0" fill="none" stroke="var(--on-rail)" stroke-width="3" stroke-linecap="round"/></svg></span>
    {rail}
    <div class="foot"><a aria-label="Notifications">{icon("bell", "icon lg")}</a></div>
  </nav>
  <main class="panel">
    {sheethead(here, acts)}
    <div class="col">
{body}
    </div>
  </main>
  <nav class="bottomnav" aria-label="Main">
    <a>{icon("home")}Home</a>
    <a aria-current="page">{icon("board")}Board</a>
    <a>{icon("company")}Companies</a>
    <a>{icon("hdots")}More</a>
  </nav>
</div>
<p id="live" class="sr" role="status" aria-live="polite"></p>
{dialogs}
</body>
</html>
'''


STAGES_BEFORE = [("done", "Saved"), ("done", "Applied"), ("now", "Recruiter screen"), ("", "Hiring manager"),
                 ("", "Portfolio review"), ("", "Panel"), ("", "Offer")]
STAGES_AFTER = [("done", "Saved"), ("done", "Applied"), ("done", "Recruiter screen"), ("now", "Hiring manager"),
                ("", "Portfolio review"), ("", "Panel"), ("", "Offer")]


def job_header(stages, status, next_html, sheet_button=False):
    lis = []
    for cls, label in stages:
        inner = (icon("check") if cls == "done" else "") + label
        if sheet_button and label == "Recruiter screen":
            inner = f'<button type="button" data-open="stage" aria-label="Open the Recruiter screen stage">{inner}</button>'
        attrs = f' class="{cls}"' if cls else ""
        if cls == "now":
            attrs += ' aria-current="step"'
        lis.append(f"<li{attrs}>{inner}</li>")
    return f'''      <div class="jobhead">
        <div class="what">
          <h1>Design Lead</h1>
          <p class="facts"><span>{icon("company")}Northwind Labs</span><span>{icon("pin")}Berlin, Germany</span></p>
        </div>
        <div class="acts">
          <span class="btn">Copy context for Claude</span>
          <span class="btn icon-only" aria-label="More actions">{icon("dots")}</span>
        </div>
      </div>
      <ol class="strip" aria-label="Stages">{"".join(lis)}</ol>
      <p class="status">{status}<span class="push"><span class="btn ghost phone-only">All stages</span><span class="btn ghost">Edit stages</span></span></p>
      <section class="next" aria-label="Next action">
        <h2>Next action</h2>
        {next_html}
      </section>'''


def tabs():
    names = ["Overview", "Research", "People", "Documents", "Communications", "Timeline"]
    return ('<nav class="tabs" aria-label="Job sections">' + "".join(f"<a>{n}</a>" for n in names)
            + '<a aria-current="page" data-page-link="index.html">Prep</a></nav>')


def chip(level):
    if level is None:
        return '<span class="chip outline">unmarked</span>'
    return f'<span class="chip {level}">{level.capitalize()}</span>'


RECRUITER_BANK = [
    ("Why Northwind Labs, and why now?", None, True),
    ("What are you looking for in your next role?", "okay", False),
    ("Tell me about a time a launch did not go to plan.", "okay", False),
    ("How do you like to work with product managers?", "shaky", False),
    ("When could you start?", "solid", False),
]
HM_BANK = [
    ("Tell me about a time you led designers through a disagreement with engineering.", "shaky"),
    ("How do you decide what a team of four does not work on?", "shaky"),
    ("Walk me through a project where research changed the plan.", "okay"),
    ("What does the first 90 days look like for this role?", "shaky"),
    ("Who decides the roadmap for the notebook, and how does design take part?", "solid"),
    ("How is the team split between new features and fixing what is there?", None),
]


def bank_card(title, stage, version, qs):
    items = []
    for i, (q, level, unfilled) in enumerate(qs, 1):
        extra = '<span class="chip outline">unfilled</span>' if unfilled else ""
        mark = chip(level) if level else '<span class="chip outline">unmarked</span>'
        items.append(f'<li><span class="n">{i}.</span><span class="q">{q}</span>{extra}{mark}</li>')
    return f'''<section class="bank" aria-label="{title}">
            <header><h2>{title}</h2><span>{stage}</span><span>Version {version}</span><span>{len(qs)} questions</span></header>
            <ol>{"".join(items)}</ol>
          </section>'''


# ---------------------------------------------------------------- index (Prep tab, before)
def index():
    body = draftnote("Draft with a made-up job. The Recruiter screen took place on Nov 28 and has no debrief yet. "
                     "Wired: Debrief opens the quick form, and the Recruiter screen chip in the stage strip opens its sheet "
                     "with Debrief this interview. The banks are drawn short; the real Prep tab keeps its listen, drill and document parts.") + "\n"
    body += job_header(
        STAGES_BEFORE,
        '<b>Recruiter screen</b><span>Current</span><span>Nov 28, 2026, 3:00 PM</span><span>Stage 3 of 7</span>',
        '<p>No next action.</p>\n        <span class="btn">Add</span>', sheet_button=True)
    body += f'''
      <div>
        {tabs()}
        <div class="preptab">
          {bank_card("Questions for the recruiter screen", "Recruiter screen", 1, RECRUITER_BANK)}
          {bank_card("Questions for the hiring manager call", "Hiring manager", 1, [(q, l, False) for q, l in HM_BANK])}
          <section class="debriefs" aria-labelledby="h-debriefs">
            <header><h2 id="h-debriefs">Debriefs</h2><p>Write down how each interview went. Marks, the bank, the next action and the stage move only when you apply.</p></header>
            <ul class="drows">
              <li class="drow"><b>Recruiter screen</b><time datetime="2026-11-28T15:00">Nov 28, 2026</time><span class="st">No debrief yet</span><a class="btn primary" data-page-link="new.html">Debrief</a></li>
            </ul>
          </section>
          <section class="docs" aria-labelledby="h-docs">
            <h2 id="h-docs">Prep documents</h2>
            <ul>
              <li>Questions for the recruiter screen<span>Question bank</span><span>v1</span></li>
              <li>Questions for the hiring manager call<span>Question bank</span><span>v1</span></li>
            </ul>
          </section>
        </div>
      </div>'''
    sheet = f'''<dialog id="stage" class="sheet" aria-labelledby="stage-title">
  <div class="sheetbody">
    <header>
      <div class="what"><h2 id="stage-title">Recruiter screen</h2><p>Design Lead at Northwind Labs</p></div>
      <button type="button" class="btn ghost icon-only" data-close aria-label="Close">{icon("x")}</button>
    </header>
    <dl>
      <dt>When</dt><dd>Nov 28, 2026, 3:00 PM</dd>
      <dt>Format</dt><dd>Video call</dd>
      <dt>Status</dt><dd>Current stage</dd>
    </dl>
    <a class="btn primary" data-page-link="new.html">Debrief this interview</a>
    <div class="field"><label for="s-notes">Notes</label><textarea id="s-notes" placeholder="What happened in this stage"></textarea></div>
    <p class="help" style="font-size:12px;color:var(--muted)">Debrief this interview shows for interview stages that have taken place. Saved and Applied never show it.</p>
  </div>
</dialog>'''
    return page("Prep tab with Debriefs", body, sheet)


# ---------------------------------------------------------------- new (quick form)
def radio_seg(name, options, checked=None, small=False, legend_id=None):
    out = []
    for i, (val, label) in enumerate(options):
        c = " checked" if checked == val else ""
        out.append(f'<label><input type="radio" name="{name}" value="{val}"{c}>{label}</label>')
    cls = "radios small" if small else "radios"
    role = f' role="radiogroup" aria-labelledby="{legend_id}"' if legend_id else ""
    return f'<div class="{cls}"{role}>{"".join(out)}</div>'


OUTCOMES = [("held", "Held"), ("wobbled", "Wobbled"), ("missed", "Missed")]


def qitem_bank(idx, text, where, outcome, said=""):
    rid = f"q{idx}"
    return f'''<li class="qitem">
                <div class="top">
                  <div class="qtext"><b id="{rid}-t">{text}</b><span>{where}</span></div>
                  <button type="button" class="btn ghost icon-only" data-remove aria-label="Remove this question">{icon("x")}</button>
                </div>
                {radio_seg(rid + "-went", OUTCOMES, outcome, True, rid + "-t")}
                <div class="field"><label for="{rid}-said">What you said (optional)</label><input id="{rid}-said" value="{said}"></div>
              </li>'''


def qitem_typed(idx, text, outcome):
    rid = f"q{idx}"
    return f'''<li class="qitem">
                <div class="top">
                  <div class="field"><label for="{rid}-text">What they asked</label><input id="{rid}-text" value="{text}"></div>
                  <button type="button" class="btn ghost icon-only" data-remove aria-label="Remove this question" style="margin-top:26px">{icon("x")}</button>
                </div>
                <p id="{rid}-lab" class="limitnote">How it went</p>
                {radio_seg(rid + "-went", OUTCOMES, outcome, True, rid + "-lab")}
                <div class="field"><label for="{rid}-said">What you said (optional)</label><input id="{rid}-said"></div>
              </li>'''


def fuitem(idx, text, due):
    return f'''<li class="fuitem">
                <div class="field"><label for="fu{idx}">What you promised</label><input id="fu{idx}" value="{text}"></div>
                <div class="field date"><label for="fu{idx}-due">Due (optional)</label><input id="fu{idx}-due" type="date" value="{due}"></div>
                <button type="button" class="btn ghost icon-only" data-remove aria-label="Remove this follow-up">{icon("x")}</button>
              </li>'''


def new():
    bank_opts = "".join(
        f'<option value="{q}" data-where="Question {i} in Questions for the recruiter screen"></option>'
        for i, (q, _, _) in enumerate(RECRUITER_BANK, 1)) + "".join(
        f'<option value="{q}" data-where="Question {i} in Questions for the hiring manager call"></option>'
        for i, (q, _) in enumerate(HM_BANK, 1))
    body = draftnote("Quick debrief, filled in the way the done-when scenario fills it. Wired: pick a bank question, add a typed one, "
                     "add follow-ups up to six, read a text file into the notes, and Save debrief (empty shows the error; filled opens the review). Nothing is saved.") + "\n"
    body += f'''      <div class="doc solo">
      <header class="pagehead"><h1>Debrief: Recruiter screen</h1></header>
      <form id="dform" class="dform" novalidate>
        <div class="field" style="max-width:24rem">
          <label for="f-stage">Interview</label>
          <span class="selectwrap"><select id="f-stage" data-keep><option>Recruiter screen, Nov 28, 2026</option><option>Hiring manager, Dec 5, 2026</option><option>Portfolio review, not scheduled</option><option>Panel, not scheduled</option></select>{icon("plus").replace('class="icon"', 'class="icon" style="display:none"')}<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>
        </div>

        <fieldset>
          <legend id="l-rating">How it went</legend>
          {radio_seg("rating", [("1", '<span class="n">1</span>Rough'), ("2", '<span class="n">2</span>Below par'), ("3", '<span class="n">3</span>Fine'), ("4", '<span class="n">4</span>Good'), ("5", '<span class="n">5</span>Great')], "4", False, "l-rating")}
        </fieldset>

        <fieldset>
          <legend>Questions asked</legend>
          <ul class="qlist">
            {qitem_bank(1, "Why Northwind Labs, and why now?", "Question 1 in Questions for the recruiter screen", "held", "The notebook team ships weekly and I want to set up design review for a team that size.")}
            {qitem_bank(2, "Tell me about a time a launch did not go to plan.", "Question 3 in Questions for the recruiter screen", "missed")}
            {qitem_typed(3, "How do you run a design critique when engineers are in the room?", "held")}
          </ul>
          <div class="adder">
            <div class="field"><label for="f-pick">Pick a question from your bank</label><input id="f-pick" list="bankq" data-pick data-keep placeholder="Search 11 questions"></div>
            <button type="button" class="btn" data-add-q>{icon("plus")}Add a question they asked</button>
          </div>
          <datalist id="bankq">{bank_opts}</datalist>
        </fieldset>

        <fieldset>
          <legend>Follow-ups promised</legend>
          <ul class="fulist">
            {fuitem(1, "Send the booking flow case study", "2026-12-04")}
          </ul>
          <div class="adder"><button type="button" class="btn" data-add-fu>{icon("plus")}Add a follow-up</button><span class="limitnote" data-fu-limit hidden>Six follow-ups at most.</span></div>
        </fieldset>

        <fieldset>
          <legend id="l-next">Next steps heard</legend>
          {radio_seg("next", [("next_round", "Next round"), ("waiting", "Waiting"), ("rejected", "Rejected"), ("withdrawn", "Withdrawn")], "next_round", False, "l-next")}
          <div class="field"><label for="f-said-next">What they said</label><input id="f-said-next" value="Ines will send times for the hiring manager call this week."></div>
        </fieldset>

        <fieldset>
          <legend><label for="f-else">Anything else</label></legend>
          <div class="field"><textarea id="f-else" class="short">The team is six designers across two product areas.</textarea></div>
        </fieldset>

        <fieldset>
          <legend><label for="f-notes">Transcript or notes</label></legend>
          <p class="sechint">Optional. Text that already uses the debrief headings is read as it is; anything else is kept under Transcript. Up to 1 MiB.</p>
          <div class="field"><textarea id="f-notes"></textarea></div>
          <div class="field"><label for="f-file">Choose a file (.txt, .md, .vtt, .srt)</label><input id="f-file" type="file" accept=".txt,.md,.vtt,.srt,text/plain,text/markdown,text/vtt"><span class="help" data-file-note role="status" hidden></span></div>
        </fieldset>

        <p class="formerr" data-empty-error tabindex="-1" role="alert" hidden>{icon("alert")}Fill in the form or paste some text first.</p>
        <div class="formfoot">
          <button type="submit" class="btn primary">Save debrief</button>
          <a class="btn" data-page-link="index.html">Cancel</a>
        </div>
      </form>
      <template id="tpl-qbank">{qitem_bank(9, "", "", None)}</template>
      <template id="tpl-q">{qitem_typed(9, "", None)}</template>
      <template id="tpl-fu">{fuitem(9, "", "")}</template>'''
    return page("Quick debrief", body + "\n      </div>", here="Debrief")


# ---------------------------------------------------------------- review rows
def row(kind, state, lead, sub_html, effects, edit_title, extra_attrs="", rmain_extra="", ask=None, written=None):
    """One suggestion: what was heard, what Accept changes (key, value pairs), one decision control."""
    eff = "".join(f'<li><span class="k">{k}</span><span class="v">{v}</span></li>' for k, v in effects)
    if written:
        eff += f'<li class="more"><details><summary>Show what is written to the bank</summary>{written}</details></li>'
    words = {"pending": "Not decided", "accepted": "Accepted", "rejected": "Rejected", "applied": "Applied"}
    if kind == "asked" and not ask:
        ask = lead
    ask_attr = f' data-ask="{ask}"' if ask else ""

    def pressed(s):
        return str(state == s).lower()

    label = lead.replace('"', "")
    return f'''<li class="row" tabindex="0" data-kind="{kind}" data-state="{state}" data-edit-title="{edit_title}"{ask_attr}{extra_attrs} aria-label="{label}">
                <div class="rmain">
                  <p class="lead">{lead}</p>
                  {f'<p class="sub">{sub_html}</p>' if sub_html else ''}
                  {rmain_extra}
                </div>
                {f'<ul class="effects" aria-label="What Accept changes">{eff}</ul>' if eff else ''}
                <div class="ract">
                  <span class="state">{icon("check", "icon i-ok")}{icon("alert", "icon i-skip")}<span data-state-word>{words[state]}</span></span>
                  <div class="decide" role="group" aria-label="Decision">
                    <button type="button" class="dbtn" data-accept aria-pressed="{pressed('accepted')}">{icon("circle", "icon i-off")}{icon("check", "icon i-on")}Accept</button>
                    <button type="button" class="dbtn" data-reject aria-pressed="{pressed('rejected')}">{icon("circle", "icon i-off")}{icon("x", "icon i-on")}Reject</button>
                  </div>
                  <button type="button" class="btn ghost edit" data-edit><span data-edit-word>Edit</span></button>
                </div>
              </li>'''


def group(title, rows_html, n, note=""):
    gid = "g-" + title.lower().replace(" ", "-").replace("'", "")
    return f'''<section class="group" aria-labelledby="{gid}">
            <header><h2 id="{gid}">{title}<span class="count">{n}</span></h2>{f'<p class="gnote">{note}</p>' if note else ''}<button type="button" class="btn ghost" data-accept-all>Accept all</button></header>
            <ol class="rows">{rows_html}</ol>
          </section>'''


def mark_effect(frm, to):
    if to is None:
        return ("Mark", f"Already {chip(frm)}")
    return ("Mark", f"{chip(frm)} to {chip(to)}")


def asked_sub(went, where, check=False):
    c = f'<span class="check">{icon("help")}Check this match</span>' if check else ""
    return f'<span class="went">{went}</span><span>{where}</span>{c}'


NEW_BLOCK = '''### 7. "How do you run a design critique when engineers are in the room?" ⚠️

**Spine:**

**Why:** Asked in the Recruiter screen. Write the Say block.'''


WAIVE_ICO2 = ("<!-- unslop-waive ICO-2 · the warning sign is in the markdown the app writes into the bank, "
              "the spec's unfilled marker · document text shown in a pre, not chrome -->\n")


def form_rows(state="accepted"):
    rb = "Questions for the recruiter screen"
    r = [
        row("asked", state, "Why Northwind Labs, and why now?", asked_sub("Held", f"Question 1 in {rb}"),
            [mark_effect(None, "okay")], "Edit this question", ' data-match="r1"'),
        row("asked", state, "Tell me about a time a launch did not go to plan.", asked_sub("Missed", f"Question 3 in {rb}"),
            [mark_effect("okay", "shaky")], "Edit this question", ' data-match="r3"'),
        row("asked", state, "How do you run a design critique when engineers are in the room?", asked_sub("Held", "Not in your bank"),
            [("Adds", "Question 7 to Questions for the hiring manager call, the next interview's bank, flagged unfilled")],
            "Edit this question", ' data-match="none" data-newq data-skip-row', written=f"{WAIVE_ICO2}<pre>{NEW_BLOCK}</pre>"),
    ]
    note = ("Recorded as asked in the Recruiter screen." if state == "applied"
            else "Accept records each one as asked in the Recruiter screen.")
    asked = group("Asked", "".join(r), 3, note)
    lib = group("Library", row("library", state, "New answer: Why Northwind Labs, and why now?",
                               "<span>For question 1, which has no Say block yet</span>",
                               [("Says", "The notebook team ships weekly and I want to set up design review for a team that size.")],
                               "Edit this library item"), 1)
    fu = group("Follow-ups", row("follow_up", state, "Send the booking flow case study",
                                 '<span>Due <time datetime="2026-12-04">Dec 4, 2026</time></span>',
                                 [("Next action", "Becomes this, due Dec 4, 2026, 9:00 AM. Today there is none.")],
                                 "Edit this follow-up"), 1)
    notes = group("Stage notes", row("outcome", state, "Debrief 28 Nov 2026: 4 of 5.", "",
                                     [("Adds", "The team is six designers across two product areas."),
                                      ("To", "The Recruiter screen notes, after what is there")],
                                     "Edit the stage notes"), 1)
    nxt = group("What's next", row("pipeline", state, "Move to Hiring manager",
                                   "<span>Next round: Ines will send times for the hiring manager call this week.</span>",
                                   [], "Edit what's next"), 1)
    return asked + lib + fu + notes + nxt


def edit_dialog():
    return f'''<dialog id="edit" aria-labelledby="edit-title">
  <form class="dlg" method="dialog">
    <div><h2 id="edit-title">Edit this question</h2><p class="desc">Changes stay a suggestion until you apply.</p></div>
    <div data-for-kind="asked">
      <fieldset>
        <p>They asked: '<span id="e-ask"></span>'</p>
        <div class="field">
          <label for="e-match">Matches</label>
          <span class="selectwrap"><select id="e-match">
            <option value="r1">1. Why Northwind Labs, and why now? (recruiter screen)</option>
            <option value="r2">2. What are you looking for in your next role? (recruiter screen)</option>
            <option value="r3">3. Tell me about a time a launch did not go to plan. (recruiter screen)</option>
            <option value="r4">4. How do you like to work with product managers? (recruiter screen)</option>
            <option value="h2">2. How do you decide what a team of four does not work on? (hiring manager)</option>
            <option value="none">Not in the bank</option>
          </select><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>
        </div>
        <div class="field"><span id="e-went">How it went</span>{radio_seg("e-went", OUTCOMES, "held", True, "e-went")}</div>
        <div class="field">
          <label for="e-mark">Mark</label>
          <span class="selectwrap"><select id="e-mark"><option>Unmarked to okay (from how it went)</option><option>Unmarked to shaky</option><option>Unmarked to solid</option><option>Leave the mark</option></select><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>
        </div>
        <div data-newq hidden>
          <fieldset>
            <legend>New question for the bank</legend>
            <div class="field"><label for="e-q">Question</label><input id="e-q" value="How do you run a design critique when engineers are in the room?"></div>
            <div class="field"><label for="e-spine">Spine (optional)</label><input id="e-spine"></div>
            <div class="field"><label for="e-say">Say (optional)</label><textarea id="e-say" class="mid"></textarea><small>Without a Say block the question goes in flagged unfilled.</small></div>
            <div class="field"><label for="e-bank">Bank</label><span class="selectwrap"><select id="e-bank"><option>Questions for the hiring manager call</option><option>Questions for the recruiter screen</option><option>Do not add to the bank</option></select><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span></div>
          </fieldset>
        </div>
      </fieldset>
    </div>
    <div data-for-kind="library" hidden><fieldset>
      <div class="field"><label for="e-ltitle">Title</label><input id="e-ltitle" value="Why Northwind Labs, and why now?"></div>
      <div class="field"><label for="e-lbody">Text</label><textarea id="e-lbody">The notebook team ships weekly and I want to set up design review for a team that size.</textarea></div>
    </fieldset></div>
    <div data-for-kind="follow_up" hidden><fieldset>
      <div class="field"><label for="e-fu">What you promised</label><input id="e-fu" value="Send the booking flow case study"></div>
      <div class="field"><label for="e-fudue">Due (optional)</label><input id="e-fudue" type="date" value="2026-12-04"></div>
    </fieldset></div>
    <div data-for-kind="outcome" hidden><fieldset>
      <div class="field"><label for="e-notes">Stage notes</label><textarea id="e-notes">Debrief 28 Nov 2026: 4 of 5.

The team is six designers across two product areas.</textarea></div>
    </fieldset></div>
    <div data-for-kind="pipeline" hidden><fieldset>
      <span id="e-pl">What happens to the job</span>
      {radio_seg("e-pl", [("move", "Move to Hiring manager"), ("rejected", "Close as rejected"), ("withdrawn", "Close as withdrawn")], "move", True, "e-pl")}
    </fieldset></div>
    <footer>
      <button type="button" class="btn" data-close>Cancel</button>
      <button type="submit" class="btn primary">Save changes</button>
    </footer>
  </form>
</dialog>'''


def delete_dialog():
    return f'''<dialog id="delete" class="pop" aria-labelledby="del-title">
  <form class="dlg" method="dialog">
    <div><h2 id="del-title">Delete this debrief</h2></div>
    <div class="body"><p>This removes every version of this debrief, its suggestions and any recording. Questions you recorded as asked and anything already applied stay.</p></div>
    <p class="filed" data-saved hidden role="status">Draft only: nothing was deleted.</p>
    <footer>
      <button type="button" class="btn" data-close>Cancel</button>
      <button type="submit" class="btn danger">Delete debrief</button>
    </footer>
  </form>
</dialog>'''


DOC = '<a class="linkish" data-page-link="index.html">Debrief, version 1</a>'
WHEN = '<time datetime="2026-11-28T15:00">Nov 28, 2026, 3:00 PM</time>'
DELETE = f'<button type="button" class="btn ghost del" data-open="delete" aria-haspopup="dialog" aria-label="Delete this debrief">{icon("trash")}<span>Delete this debrief</span></button>'
KEYS = '<span class="keys">On a focused row <kbd>A</kbd> accepts <kbd>R</kbd> rejects <kbd>E</kbd> edits</span>'


def facts(items):
    """The few facts about a debrief, as label and value pairs: (label, value html, extra attrs)."""
    return '<dl class="factsrow">' + "".join(f"<div{a}><dt>{k}</dt><dd>{v}</dd></div>" for k, v, a in items) + "</dl>"


def doc_open(title_html, items):
    """Opens a document page: title, the details column, then the main column. Close it with DOC_END."""
    return f'''      <div class="doc">
        <header class="pagehead"><h1>{title_html}</h1></header>
        <aside class="props" aria-label="Details">{facts(items)}</aside>
        <div class="main">'''


def review_head(source, went=None, stage_label="Recruiter screen"):
    items = [("Interview", WHEN, "")]
    if went:
        items.append(("How it went", went, ""))
    items += [("From", source, ""), ("Document", DOC, "")]
    return doc_open(f'Debrief: <span data-stage-label>{stage_label}</span>', items)


def applybar(n_acc, n_wait):
    label = "Apply 1 change" if n_acc == 1 else f"Apply {n_acc} changes"
    return f'''      <p class="hint" data-done-note role="status" hidden>Marked as reviewed. Suggestions you did not decide stay here, and Home stops listing this debrief. Draft only: nothing was saved.</p>
      <div class="applybar" role="region" aria-label="Apply">
        <p data-bar-text><b>{n_acc} accepted</b>, {n_wait} not decided</p>
        <button type="button" class="btn" data-done>Done reviewing</button>
        <button type="button" class="btn primary" data-apply>{label}</button>
      </div>'''


def review():
    body = draftnote("Review after Save debrief. Quick form answers start accepted, so the user checks and applies. Wired: Accept and Reject "
                     "(press the pressed one again to take it back), Edit on hover or focus (a dialog per kind), Accept all, keys A, E and R on a focused row, "
                     "Delete (a popover under its button, a small centred popup on a phone), and Apply, which opens the applied state.") + "\n"
    body += review_head("Your quick form", "<span><b>4 of 5</b>, Good</span>")
    body += f'''
      <p class="reviewbar"><span>Nothing changes until you apply.</span>{KEYS}</p>
      <div class="groups">
          {form_rows()}
      </div>
{applybar(7, 0)}'''
    return page("Debrief review", body + DOC_END, edit_dialog() + delete_dialog(), here="Debrief", acts=DELETE)


def review_pasted():
    rb, hm = "Questions for the recruiter screen", "Questions for the hiring manager call"
    rows_asked = "".join([
        row("asked", "pending", "Why Northwind Labs, and why now?", asked_sub("Held", f"Question 1 in {rb}"),
            [mark_effect(None, "okay")], "Edit this question", ' data-match="r1"'),
        row("asked", "pending", "How do you choose what the team does not build?", asked_sub("Wobbled", f"Question 2 in {hm}", check=True),
            [mark_effect("shaky", None)], "Edit this question", ' data-match="h2"',
            '<p class="why">Why: <q>I listed three things and lost the thread.</q></p>'),
        row("asked", "pending", "Tell me about a time a launch did not go to plan.", asked_sub("Missed", f"Question 3 in {rb}"),
            [mark_effect("okay", "shaky")], "Edit this question", ' data-match="r3"',
            '<p class="why">Why: I blanked on a second example.</p>'),
        row("asked", "pending", "What would you change in our booking flow first?", asked_sub("Unclear", "Not in your bank"),
            [("Adds", f"Question 7 to {hm}, flagged unfilled")], "Edit this question", ' data-match="none" data-newq'),
    ])
    body = draftnote("A debrief pushed from a file with no interview named. Parser suggestions start undecided, a weak match says Check this match, "
                     "and two lines the grammar could not read are listed. Wired: Pick the interview, a popover under its button (Apply stays off until then), Accept, Reject, Edit, Accept all.") + "\n"
    body += doc_open("Debrief round 1", [("Interview", "<span data-stage-label></span>", " data-stage-picked-only hidden"), ("How it went", "<span><b>3 of 5</b>, Fine</span>", ""), ("From", "Your debrief", ""), ("Document", DOC, "")])
    body += f'''
      <section class="notice" data-which-banner aria-labelledby="h-which">
        {icon("help", "icon lg")}
        <div class="what"><h2 id="h-which">Which interview was this?</h2><p>The file was pushed without an interview, so it cannot be applied yet.</p></div>
        <button type="button" class="btn" data-open="which" aria-haspopup="dialog">Pick the interview</button>
      </section>
      <section class="notice" aria-labelledby="h-unread">
        {icon("alert", "icon lg")}
        <div class="what"><h2 id="h-unread">2 lines were not read</h2>
          <ul>
            <li>Under 'What would you change in our booking flow first?', <q>**Went:** fine</q> is not held, wobbled or missed, so the outcome is unclear.</li>
            <li>The follow-up 'Share two references' says <q>(due 2026-13-40)</q>, which is not a date, so it has none.</li>
          </ul>
        </div>
      </section>
      <p class="reviewbar"><span>Nothing changes until you apply.</span>{KEYS}</p>
      <div class="groups">
          {group("Asked", rows_asked, 4, "Accept records each one as asked in this interview.")}
          {group("Library", row("library", "pending", "New story: Clinic calendar rebuild", "<span>From Landed</span>",
                                [("Says", "Cut the booking steps from seven to four after sitting at two clinic front desks.")], "Edit this library item"), 1)}
          {group("Follow-ups", row("follow_up", "pending", "Share two references", "<span>No due date</span>",
                                   [("Next action", "Becomes this, due tomorrow at 9:00 AM. Today there is none.")], "Edit this follow-up"), 1)}
          {group("Stage notes", row("outcome", "pending", "Debrief 28 Nov 2026: 3 of 5.", "",
                                    [("Adds", "Did not land: the second launch example; the team-size question.")], "Edit the stage notes"), 1)}
          {group("What's next", row("pipeline", "pending", "Move to Hiring manager", "<span>Next round: they will call next week.</span>", [], "Edit what's next"), 1)}
      </div>
{applybar(0, 8)}'''
    which = f'''<dialog id="which" class="pop" aria-labelledby="which-title">
  <form class="dlg" method="dialog">
    <div><h2 id="which-title">Which interview was this?</h2><p class="desc">The debrief moves to that stage. Saved and Applied are not interviews, so they are not listed.</p></div>
    <fieldset>
      <legend class="sr">Interview</legend>
      <div class="radios stack" role="radiogroup" aria-labelledby="which-title">
        <label><input type="radio" name="which" value="Recruiter screen">Recruiter screen<span>Nov 28, 2026</span></label>
        <label><input type="radio" name="which" value="Hiring manager">Hiring manager<span>Dec 5, 2026</span></label>
        <label><input type="radio" name="which" value="Portfolio review">Portfolio review<span>Not scheduled</span></label>
        <label><input type="radio" name="which" value="Panel">Panel<span>Not scheduled</span></label>
      </div>
    </fieldset>
    <p class="formerr" data-pick-err hidden role="alert">{icon("alert")}Pick one of the interviews.</p>
    <footer>
      <button type="button" class="btn" data-close>Cancel</button>
      <button type="submit" class="btn primary">Use this interview</button>
    </footer>
  </form>
</dialog>'''
    return page("Pasted debrief review", body + DOC_END, edit_dialog() + delete_dialog() + which, ' data-needs-stage', here="Debrief", acts=DELETE)


def review_empty():
    body = draftnote("A short note pasted as a debrief, under 200 characters and without the debrief headings: there is nothing to propose. "
                     "The way on is the quick form, whose save puts the form above the note as a new version.") + "\n"
    body += review_head("Your debrief")
    body += f'''
      <section class="empty" aria-labelledby="h-empty">
        <h2 id="h-empty">No suggestions in this debrief</h2>
        <p>It has none of the debrief headings, such as Asked or Follow-ups, so there is nothing to read. Your note is kept as it is.</p>
        <a class="btn primary" data-page-link="new.html?empty=1">Fill in the quick form</a>
      </section>
      <section class="notice" aria-label="Your note">
        {icon("file", "icon lg")}
        <div class="what"><h2>Your note</h2><p>Good call with Ines. Asked about the team and why Northwind. Need to send the case study. Next round likely.</p></div>
      </section>'''
    return page("Debrief with no suggestions", body + DOC_END, delete_dialog(), here="Debrief", acts=DELETE)


def applied():
    rows = form_rows("applied")
    body = draftnote("After Apply 7 changes. Every row is applied, the bar is gone and a second Apply would find nothing. "
                     "The variant with one skipped row (the bank was deleted between review and Apply) keeps that row and offers Apply 1 change once the bank is back.") + "\n"
    body += review_head("Your quick form", "<span><b>4 of 5</b>, Good</span>")
    body += f'''
      <section class="notice" aria-labelledby="h-applied" data-clean-variant>
        {icon("check", "icon lg")}
        <div class="what"><h2 id="h-applied">Applied 7 changes</h2><p>2 marks changed, 1 new question, 1 library item, next action set, stage notes added, moved to Hiring manager.</p></div>
        <a class="btn" data-page-link="prep-after.html">See the Prep tab</a>
      </section>
      <section class="notice" aria-labelledby="h-skipped" data-skip-variant hidden>
        {icon("alert", "icon lg")}
        <div class="what"><h2 id="h-skipped">Applied 6 changes. Skipped 1: the bank was removed.</h2><p>Questions for the hiring manager call was deleted after this review opened. Restore it or pick another bank in Edit, then apply the rest.</p></div>
        <a class="btn" data-page-link="prep-after.html">See the Prep tab</a>
      </section>
      <div class="groups">
          {rows}
      </div>
      <div class="applybar" role="region" aria-label="Apply" data-skip-variant hidden>
        <p><b>1 accepted</b> and not applied yet.</p>
        <a class="btn primary" data-page-link="applied.html">Apply 1 change</a>
      </div>
      <div class="toast" role="status" data-clean-variant>{icon("check")}Applied 7 changes</div>
      <div class="toast warn" role="status" data-skip-variant hidden>{icon("alert")}Applied 6 changes. Skipped 1: the bank was removed.</div>'''
    return page("Debrief applied", body + DOC_END, delete_dialog(), here="Debrief", acts=DELETE)


def prep_after():
    hm = [(q, l, False) for q, l in HM_BANK] + [("How do you run a design critique when engineers are in the room?", None, True)]
    rb = [(q, l, u) for q, l, u in RECRUITER_BANK]
    rb[0] = (rb[0][0], "okay", True)
    rb[2] = (rb[2][0], "shaky", False)
    body = draftnote("The Prep tab after Apply: the job moved to Hiring manager, the next action is the follow-up, both marks changed, "
                     "the hiring manager bank has version 2 with question 7 flagged unfilled, and the Debriefs block says Applied. "
                     "The Library answer for question 1 shows on the Library page, not here.") + "\n"
    body += job_header(
        STAGES_AFTER,
        '<b>Hiring manager</b><span>Current</span><span>Dec 5, 2026, 1:00 PM</span><span>Stage 4 of 7</span>',
        '<p><b>Send the booking flow case study</b> <time datetime="2026-12-04T09:00">Dec 4, 2026, 9:00 AM</time></p>\n        <span class="btn">Done</span>')
    body += f'''
      <div>
        {tabs()}
        <div class="preptab">
          {bank_card("Questions for the hiring manager call", "Hiring manager", 2, hm)}
          {bank_card("Questions for the recruiter screen", "Recruiter screen", 1, rb)}
          <section class="debriefs" aria-labelledby="h-debriefs">
            <header><h2 id="h-debriefs">Debriefs</h2><p>Write down how each interview went. Marks, the bank, the next action and the stage move only when you apply.</p></header>
            <ul class="drows">
              <li class="drow"><b>Recruiter screen</b><time datetime="2026-11-28T15:00">Nov 28, 2026</time><span class="st done">Applied Nov 28</span><a class="btn" data-page-link="applied.html">Open</a></li>
            </ul>
          </section>
          <section class="docs" aria-labelledby="h-docs">
            <h2 id="h-docs">Prep documents</h2>
            <ul>
              <li>Questions for the hiring manager call<span>Question bank</span><span>v2, edited by your debrief</span></li>
              <li>Questions for the recruiter screen<span>Question bank</span><span>v1</span></li>
              <li><a class="linkish" data-page-link="applied.html">Debrief: Recruiter screen</a><span>Debrief</span><span>v1</span></li>
            </ul>
          </section>
        </div>
      </div>'''
    return page("Prep tab after Apply", body)


def phone():
    frames = [("index.html", "Prep tab"), ("index.html?sheet=1", "Stage sheet"), ("new.html", "Quick form"),
              ("review.html", "Review"), ("review-pasted.html", "Pasted, no stage"), ("applied.html", "Applied"),
              ("prep-after.html", "Prep after Apply")]
    figs = "".join(f'<figure><iframe data-src="{f}" title="{c} at 375 wide" loading="lazy"></iframe><figcaption>{c}, 375 wide</figcaption></figure>' for f, c in frames)
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Draft: Debrief on a phone</title>
<script src="draft.js"></script>
<link rel="stylesheet" href="draft.css">
</head>
<body>
{draftnote("The Debrief screens at 375 wide, each in its own frame. Each frame scrolls and works like the full page. Dialogs open full screen on a phone.").replace(NOTE_END, "")}
<div class="col wide">
  <h1>On a phone</h1>
  <div class="frames">{figs}</div>
</div>
</body>
</html>
'''


PAGES = {
    "index.html": index, "new.html": new, "review.html": review, "review-pasted.html": review_pasted,
    "review-empty.html": review_empty, "applied.html": applied, "prep-after.html": prep_after, "phone.html": phone,
}

if __name__ == "__main__":
    for name, fn in PAGES.items():
        (HERE / name).write_text(fn(), encoding="utf-8")
    print(f"wrote {len(PAGES)} pages")
