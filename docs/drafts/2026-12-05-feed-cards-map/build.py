"""Builds the draft pages (index.html, job.html, map.html) from one list of made-up roles.

Run: python3 build.py   (needs rail.html beside it, the rail markup from the Communications draft)
"""
from pathlib import Path

HERE = Path(__file__).parent
RAIL = (HERE / "rail.html").read_text()

# Made-up logos: simple shapes, no real brand.
LOGOS = {
    "Northwind Labs": '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#1e3a5f"/><path d="M10 28V12l10 10 10-10v16" fill="none" stroke="#7dd3fc" stroke-width="4" stroke-linejoin="round"/></svg>',
    "Acme Robotics": '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#f97316"/><circle cx="20" cy="20" r="9" fill="none" stroke="#fff" stroke-width="4"/><circle cx="20" cy="20" r="3" fill="#fff"/></svg>',
    "Lumen Health": '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#ecfdf5"/><path d="M20 9v22M9 20h22" stroke="#059669" stroke-width="6" stroke-linecap="round"/></svg>',
    "Harbor & Pine": '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#14532d"/><path d="M20 8 29 24H11z M20 16 31 32H9z" fill="#bbf7d0"/></svg>',
    "Quillfield": '<svg viewBox="0 0 40 40"><rect width="40" height="40" fill="#4c1d95"/><path d="M12 30c4-12 10-18 18-20-2 8-8 14-20 18" fill="#e9d5ff"/></svg>',
}

ROLES = [
    dict(id="nw-collab", title="Senior Product Designer, Collaboration", company="Northwind Labs",
         about="Shared whiteboards and docs for hardware teams.", mode="Hybrid", place="Berlin, Germany",
         pay="€85K to €105K", size="304 people", industry="Software", fit=("ok", "78 Good fit"),
         posted="Dec 2", new=True, city="berlin"),
    dict(id="acme-fleet", title="Lead Product Designer, Fleet", company="Acme Robotics",
         about="Warehouse robots and the software that runs them.", mode="Remote", place="Canada",
         pay="$150K to $175K", size="1,200 people", industry="Robotics", fit=("ok", "84 Good fit"),
         posted="Dec 4", new=True, city="remote"),
    dict(id="acme-floor", title="Product Designer, Floor Tools", company="Acme Robotics",
         about="Warehouse robots and the software that runs them.", mode="Hybrid", place="Boston, United States",
         pay="Pay not listed", size="1,200 people", industry="Robotics", fit=("mid", "62 Mixed"),
         posted="Nov 28", new=False, city="boston"),
    dict(id="lumen-pdm", title="Product Design Manager, Patient App", company="Lumen Health",
         about="Booking, records and care plans for clinics.", mode="On-site", place="Toronto, Canada",
         pay="$140K to $160K", size="540 people", industry="Health", fit=("ok", "81 Good fit"),
         posted="Dec 3", new=True, city="toronto"),
    dict(id="hp-ds", title="Design Systems Designer", company="Harbor & Pine",
         about="Accounting for independent shops.", mode="Hybrid", place="Montreal, Canada",
         pay="$110K to $130K", size="85 people", industry="Fintech", fit=("mid", "66 Mixed"),
         posted="Dec 1", new=False, city="montreal"),
    dict(id="quill-staff", title="Staff Product Designer, Editor", company="Quillfield",
         about="A writing tool for legal teams.", mode="Remote", place="North America",
         pay="$165K to $190K", size="140 people", industry="Legal tech", fit=("ok", "88 Strong fit"),
         posted="Dec 4", new=True, city="remote"),
]

ICON = {
    "mode": '<svg class="icon" viewBox="0 0 24 24"><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/></svg>',
    "place": '<svg class="icon" viewBox="0 0 24 24"><path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2"/></svg>',
    "pay": '<svg class="icon" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>',
    "size": '<svg class="icon" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 19a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 19a6 6 0 0 0-2-4.5"/></svg>',
    "tag": '<svg class="icon" viewBox="0 0 24 24"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1"/></svg>',
    "cal": '<svg class="icon" viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    "spark": '<svg class="icon" viewBox="0 0 24 24"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/></svg>',
    "search": '<svg class="icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    "list": '<svg class="icon" viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
    "map": '<svg class="icon" viewBox="0 0 24 24"><path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14M15 6v14"/></svg>',
}


def chips(r, with_fit=True):
    out = [
        f'<li class="chip">{ICON["mode"]}{r["mode"]}</li>',
        f'<li class="chip">{ICON["place"]}{r["place"]}</li>',
        f'<li class="chip">{ICON["pay"]}{r["pay"]}</li>',
        f'<li class="chip">{ICON["size"]}{r["size"]}</li>',
        f'<li class="chip">{ICON["tag"]}{r["industry"]}</li>',
    ]
    if with_fit:
        out.append(f'<li class="chip fit-{r["fit"][0]}">{r["fit"][1]}</li>')
    return '<ul class="chips">' + "".join(out) + "</ul>"


def card(r, compact=False):
    new = '<span class="new" aria-label="New"></span>' if r["new"] else ""
    about = "" if compact else f' · {r["about"]}'
    acts = ('<div class="acts"><button class="btn primary">Add to board</button><button class="btn">Not for me</button></div>')
    return f'''<article class="card" data-city="{r["city"]}" data-href="job.html">
  <span class="logo">{LOGOS[r["company"]]}</span>
  <div class="body">
    <div>
      <h2><a class="stretch" href="job.html" data-page-link="job.html">{r["title"]}</a>{new}</h2>
      <p class="who"><a href="#company">{r["company"]}</a>{about}</p>
    </div>
    {chips(r)}
    <div class="foot">{ICON["cal"]}<span>Posted {r["posted"]}</span>{acts}</div>
  </div>
</article>'''


def page(title, current, body):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Draft: {title}</title>
<script src="draft.js"></script>
<link rel="stylesheet" href="draft.css">
<link rel="stylesheet" href="feed.css">
</head>
<body>
<div class="shell">
{RAIL}
  <main class="panel">
    <div class="col">
      <div class="draftnote">
        <p>Draft, made-up companies and roles. Wired: the whole card opens the job, the company name and the actions sit above it, actions show on hover or focus, the tabs and List / Map switch pages, a map pin or Remote filters the list. Everything else is drawn only.</p>
        <nav aria-label="Draft states">
          <div class="seg"><a data-page-link="index.html">Feed</a><a data-page-link="job.html">Job</a><a data-page-link="map.html">Map</a></div>
          <div class="seg"><a data-theme-link="light">Light</a><a data-theme-link="dark">Dark</a></div>
        </nav>
      </div>
{body}
    </div>
  </main>
</div>
</body>
</html>
'''


def feed_head(view):
    lst = ' aria-pressed="true"' if view == "list" else ""
    mp = ' aria-pressed="true"' if view == "map" else ""
    return f'''      <div class="head">
        <div><h1>Feed</h1><p>4 new roles since yesterday.</p></div>
        <div class="seg" role="group" aria-label="View"><a data-page-link="index.html"{lst}>{ICON["list"]} List</a><a data-page-link="map.html"{mp}>{ICON["map"]} Map</a></div>
      </div>
      <nav class="tabs" aria-label="Feed views">
        <a aria-current="page">To review <span class="n">6</span></a><a>Saved <span class="n">2</span></a><a>Dismissed <span class="n">0</span></a><a>Expired <span class="n">1</span></a>
      </nav>
      <div class="toolbar">
        <span class="search">{ICON["search"]} Search titles and companies</span>
        <button class="btn">Any score</button><button class="btn">All sources</button><button class="btn">Newest first</button>
      </div>'''


index = page("Feed cards", "index", feed_head("list") + '\n      <div class="cards">\n' + "\n".join(card(r) for r in ROLES) + "\n      </div>")

r = ROLES[0]
job_body = f'''      <p><a class="btn ghost" data-page-link="index.html">&larr; Back to Feed</a></p>
      <article class="sheet" aria-labelledby="jt">
        <div class="top">
          <span class="logo">{LOGOS[r["company"]]}</span>
          <div class="what">
            <h1 id="jt">{r["title"]}</h1>
            <a href="#company"><b>{r["company"]}</b></a>
            <p>{r["about"]}</p>
          </div>
          <div class="acts"><button class="btn">Open posting</button><button class="btn primary">Add to board</button></div>
        </div>
        <div class="meta">
          <span class="chip">{ICON["mode"]}{r["mode"]}</span><span class="chip">{ICON["place"]}{r["place"]}</span><span class="chip">{ICON["pay"]}{r["pay"]}</span><span class="chip">{ICON["tag"]}Senior, 6+ years</span><span class="chip fit-ok">{r["fit"][1]}</span>
          <span class="posted">Posted {r["posted"]} · seen on Greenhouse</span>
        </div>
        <section class="skills" aria-labelledby="sk">
          <h2 id="sk">{ICON["spark"]} Skills they ask for</h2>
          <ul class="chips"><li class="chip have">Prototyping</li><li class="chip have">Design systems</li><li class="chip have">Workshops</li><li class="chip">Real-time collaboration</li><li class="chip have">User research</li><li class="chip">German, nice to have</li></ul>
          <p class="key">Green: on your profile. Grey: not on it yet.</p>
        </section>
        <section class="sec" aria-labelledby="co" id="company">
          <h2 id="co">The company</h2>
          <ul class="chips"><li class="chip">{ICON["place"]}HQ Berlin</li><li class="chip">{ICON["size"]}{r["size"]}</li><li class="chip">{ICON["tag"]}{r["industry"]}</li><li class="chip">{ICON["tag"]}Series B</li></ul>
          <p class="lede">Northwind makes shared whiteboards and documents for teams that build physical products. Hardware engineers, suppliers and designers work in one file, and the tool keeps every revision of a part next to the discussion that changed it.</p>
          <a class="more" href="#company">Open company profile</a>
        </section>
        <section class="sec" aria-labelledby="ro">
          <h2 id="ro">The role</h2>
          <ul class="bul">
            <li>Own the design of live co-editing: cursors, comments and conflict handling across web and desktop.</li>
            <li>Work with one product manager and six engineers from discovery to launch.</li>
            <li>Run research with hardware teams in Berlin and Munich every quarter.</li>
            <li>Grow the design system the collaboration surfaces share.</li>
          </ul>
        </section>
        <section class="sec" aria-labelledby="ft">
          <h2 id="ft">Fit, 78</h2>
          <div class="fitrow">
            <div><b>Matches</b><span>Senior level, design systems, hybrid work, pay in your range</span></div>
            <div><b>Gaps</b><span>Relocation to Berlin, German listed as nice to have</span></div>
          </div>
        </section>
      </article>'''
job = page("Job panel", "job", job_body)

# Map: an abstract map, not real tiles. Pins sit where the cities are relative to each other.
PINS = [("toronto", 300, 250, 1, "Toronto"), ("montreal", 350, 215, 1, "Montreal"), ("boston", 380, 265, 1, "Boston"), ("berlin", 760, 190, 1, "Berlin")]
pins = "".join(
    f'<g class="pin" role="button" tabindex="0" aria-pressed="false" data-city="{c}" aria-label="{name}, {n} role"><circle class="hit" cx="{x}" cy="{y}" r="40"/><circle cx="{x}" cy="{y}" r="20"/><text x="{x}" y="{y}">{n}</text></g>'
    f'<text class="city" x="{x + 26}" y="{y + 5}">{name}</text>'
    for c, x, y, n, name in PINS
)
# The grid runs past the viewBox so the bands that "meet" leaves on a tall map still show it
grid = "".join(f'<path class="grid" d="M{x} -1500V2100"/>' for x in range(-1500, 2600, 100)) + "".join(f'<path class="grid" d="M-1500 {y}H2500"/>' for y in range(-1500, 2200, 100))
land = ('<path class="land" d="M120 120 Q260 80 420 130 L470 230 Q430 330 380 360 L300 380 Q200 360 150 300 Z"/>'
        '<path class="land" d="M640 110 Q760 80 880 130 L900 240 Q820 300 720 290 L650 230 Z"/>')
map_body = feed_head("map") + f'''
      <div class="mapwrap">
        <div class="cards" id="maplist">
{"".join(card(r, compact=True) for r in ROLES)}
        </div>
        <div class="map" role="region" aria-label="Roles on a map">
          <svg class="base" viewBox="80 60 880 360" preserveAspectRatio="xMidYMid meet" aria-hidden="false">{grid}{land}{pins}</svg>
          <button class="remote" aria-pressed="false" data-city="remote">{ICON["mode"]} Remote, 2 roles</button>
          <div class="zoom"><button class="btn icon-only" aria-label="Zoom in">+</button><button class="btn icon-only" aria-label="Zoom out">&minus;</button></div>
        </div>
      </div>'''
mp = page("Feed map", "map", map_body)

for name, html in (("index.html", index), ("job.html", job), ("map.html", mp)):
    (HERE / name).write_text(html)
print("wrote index.html, job.html, map.html")
