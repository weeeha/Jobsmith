// Draft only. The look comes from the address: ?theme=light|dark (else the system's), ?accent=blue for the
// highlighted style, ?nav=top for the top menu, ?labels=on for names under the left menu's icons. The account
// menu changes all four in place. ?ai=1 opens the job's chat sheet. ?side=open opens the left menu. Wires the
// quick form, the review rows, the apply bar and the dialogs. Nothing is saved:
// every "save" either moves to the next draft page or says so on screen.
(function () {
  var params = new URLSearchParams(location.search);
  var root = document.documentElement;
  var look = {
    theme: params.get("theme") === "light" || params.get("theme") === "dark" ? params.get("theme") : "system",
    accent: params.get("accent") === "blue" ? "blue" : "neutral",
    nav: params.get("nav") === "top" ? "top" : "left",
    labels: params.get("labels") === "on" ? "on" : "off"
  };
  var sysDark = matchMedia("(prefers-color-scheme: dark)");
  var theme;
  function applyLook() {
    theme = look.theme === "system" ? (sysDark.matches ? "dark" : "light") : look.theme;
    root.setAttribute("data-theme", theme);
    if (look.accent === "blue") root.setAttribute("data-accent", "blue"); else root.removeAttribute("data-accent");
    if (look.nav === "top") root.setAttribute("data-nav", "top"); else root.removeAttribute("data-nav");
    if (look.labels === "on") root.setAttribute("data-labels", "on"); else root.removeAttribute("data-labels");
    applySide();
  }
  // ?side=open: the left menu is open. It has no meaning under the top menu.
  var side = params.get("side") === "open";
  var sideOver = window.matchMedia("(min-width: 768px) and (max-width: 1023px)");
  function applySide() { if (side && look.nav !== "top") root.setAttribute("data-side", "open"); else root.removeAttribute("data-side"); }
  applyLook();
  // ?ai=1: this job's chat sheet is open
  var ai = params.get("ai") === "1";
  function applyAi() { if (ai) root.setAttribute("data-ai", "open"); else root.removeAttribute("data-ai"); }
  applyAi();
  // Writes the look into a link's query, so the next page opens the same way
  function carry(sp) {
    if (look.theme === "system") sp.delete("theme"); else sp.set("theme", look.theme);
    if (look.accent === "blue") sp.set("accent", "blue"); else sp.delete("accent");
    if (look.nav === "top") sp.set("nav", "top"); else sp.delete("nav");
    if (look.labels === "on") sp.set("labels", "on"); else sp.delete("labels");
  }
  // Inside a phone frame the draft strip is hidden, so the frame shows the screen alone
  if (params.get("frame")) document.documentElement.setAttribute("data-frame", "");
  var here = location.pathname.split("/").pop() || "index.html";
  // An open chat sheet follows you through the mock's own links; a link in the draft strip (plain) opens its screen as named
  // A link keeps only the switches the draft pages know, each set to its one literal value, so no attribute text reaches it
  var SWITCHES = { theme: ["light", "dark"], accent: ["blue"], nav: ["top"], labels: ["on"], frame: ["1"],
    ai: ["1"], side: ["open"], empty: ["1"], sheet: ["1"], skipped: ["1"] };
  function cleanUrl(u) {
    var out = new URLSearchParams();
    Object.keys(SWITCHES).forEach(function (k) {
      var i = SWITCHES[k].indexOf(u.searchParams.get(k));
      if (i >= 0) out.set(k, SWITCHES[k][i]);
    });
    var q = out.toString();
    return localPage(u.pathname) + (q ? "?" + q : "");
  }
  function pageUrl(file, plain) {
    var u = new URL(file, location.href);
    carry(u.searchParams);
    if (ai && !plain) u.searchParams.set("ai", "1");
    // an open menu follows you too, except where it lies over the page: there a link closes it
    if (side && !plain && !sideOver.matches) u.searchParams.set("side", "open");
    if (params.get("frame")) u.searchParams.set("frame", "1");
    return cleanUrl(u);
  }
  // Links and frames only ever open a page of this folder, never a typed-in address
  var PAGES = ["ai.html", "applied.html", "icons.html", "index.html", "new.html", "phone.html", "prep-after.html",
    "review-empty.html", "review-pasted.html", "review.html", "settings.html"];
  function localPage(path) {
    var i = PAGES.indexOf(path.split("/").pop());
    return "./" + PAGES[i < 0 ? PAGES.indexOf("index.html") : i];
  }

  document.addEventListener("DOMContentLoaded", function () {
    var live = document.getElementById("live");
    function announce(text) { if (live) { live.textContent = ""; setTimeout(function () { live.textContent = text; }, 30); } }

    // Every draft link, frame and Appearance switch follows the look; called again when the look changes
    function relink() {
      document.querySelectorAll("[data-theme-link]").forEach(function (a) {
        var t = a.getAttribute("data-theme-link");
        if (t === theme) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
        var u = new URL(location.href); carry(u.searchParams); u.searchParams.set("theme", t); u.searchParams.delete("open");
        a.href = here + u.search;
      });
      var cur = new URL(location.href);
      ["theme", "frame", "accent", "nav", "labels", "open", "chat"].forEach(function (k) { cur.searchParams.delete(k); });
      var curKey = here + cur.search;
      document.querySelectorAll("[data-page-link]").forEach(function (a) {
        var file = a.getAttribute("data-page-link");
        var mark = a.hasAttribute("data-mark");
        a.href = pageUrl(file, mark);
        if (mark) { if (file === curKey) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
      });
      document.querySelectorAll("iframe[data-src]").forEach(function (f) {
        var u = new URL(f.getAttribute("data-src"), location.href);
        carry(u.searchParams);
        u.searchParams.set("theme", theme);
        u.searchParams.set("frame", "1");
        var src = cleanUrl(u);
        if (f.getAttribute("src") !== src) f.src = src;
      });
      document.querySelectorAll("[data-look]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(look[b.getAttribute("data-look")] === b.getAttribute("data-value")));
      });
    }
    relink();

    // Dialogs: [data-open="id"] opens, [data-close] closes.
    // A small one (dialog.pop) opens in place: under the button that asked for it, on the button's side of the
    // sheet, above it when there is no room below. On a phone the stylesheet centres it instead.
    var phone = window.matchMedia("(max-width: 767px)");
    function place(d) {
      d.style.left = d.style.top = "";
      var b = d._by;
      if (!d.classList.contains("pop") || phone.matches || !b) return;
      var r = b.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight, gap = 6, edge = 8;
      var left, top, rail = b.closest(".rail");
      if (rail) {
        // from the rail it opens beside the rail, its foot level with the button's
        left = rail.getBoundingClientRect().right + edge; top = r.bottom - h;
      } else {
        var sheet = (document.querySelector(".panel") || document.body).getBoundingClientRect();
        left = (r.left + r.right) / 2 > (sheet.left + sheet.right) / 2 ? r.right - w : r.left;
        // a button in the sheet head or the top menu opens its popover under that bar, not across its edge
        var head = b.closest(".sheethead, .topnav");
        top = Math.max(r.bottom, head ? head.getBoundingClientRect().bottom : 0) + gap;
        if (top + h > window.innerHeight - edge && r.top - gap - h >= edge) top = r.top - gap - h;
      }
      left = Math.max(edge, Math.min(left, window.innerWidth - w - edge));
      top = Math.max(edge, Math.min(top, window.innerHeight - h - edge));
      d.style.left = Math.round(left) + "px"; d.style.top = Math.round(top) + "px";
    }
    function openDialog(d, b) { d._by = b || null; d.showModal(); place(d); }
    function replaceOpen() { document.querySelectorAll("dialog.pop[open]").forEach(place); }
    window.addEventListener("resize", replaceOpen);
    var sheetEl = document.querySelector(".panel");
    if (sheetEl) sheetEl.addEventListener("scroll", replaceOpen);
    document.querySelectorAll("[data-open]").forEach(function (b) {
      b.addEventListener("click", function () { openDialog(document.getElementById(b.getAttribute("data-open")), b); });
    });
    document.querySelectorAll("dialog [data-close]").forEach(function (b) {
      b.addEventListener("click", function () { b.closest("dialog").close(); });
    });
    document.querySelectorAll("dialog").forEach(function (d) {
      d.addEventListener("close", function () {
        d.querySelectorAll("[data-saved]").forEach(function (s) { s.hidden = true; });
        // Safari does not focus a button on click, so the dialog cannot hand focus back by itself
        var by = d._by || (d.id === "edit" ? editing : null);
        d.style.left = d.style.top = ""; d._by = null;
        // (focus stays on the closed dialog's button, then drops to the page body)
        var at = document.activeElement;
        if (by && by.getClientRects().length && (!at || at === document.body || d.contains(at))) by.focus();
      });
      // A click on the backdrop (outside the dialog box) closes it, as the app's Dialog and Sheet do
      d.addEventListener("click", function (e) {
        if (e.target !== d) return;
        var r = d.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
      });
    });

    // Account menu: an Appearance switch changes the page in place, the address, and every draft link after it
    document.querySelectorAll("[data-look]").forEach(function (b) {
      b.addEventListener("click", function () {
        look[b.getAttribute("data-look")] = b.getAttribute("data-value");
        applyLook();
        var u = new URL(location.href); carry(u.searchParams); u.searchParams.delete("open");
        history.replaceState(null, "", here + u.search + u.hash);
        relink();
        // when the main menu moves, the account menu follows its button to the new place
        var d = b.closest("dialog");
        if (d && d._by && !d._by.getClientRects().length) {
          document.querySelectorAll("[data-open]").forEach(function (o) { if (o.getAttribute("data-open") === d.id && o.getClientRects().length) d._by = o; });
        }
        if (d) place(d);
        announce(b.closest(".opt").querySelector("span").textContent + ": " + b.textContent);
      });
    });
    if (sysDark.addEventListener) sysDark.addEventListener("change", function () { if (look.theme === "system") { applyLook(); relink(); } });
    // A control that leads out of these screens, or would save something, says what it would do instead:
    // in its dialog, or in its section of the settings page
    document.querySelectorAll("[data-says]").forEach(function (b) {
      b.addEventListener("click", function () {
        var scope = b.closest("dialog, [data-says-scope]"), line = scope.querySelector("[data-saved]");
        line.textContent = b.getAttribute("data-says"); line.hidden = false;
        if (scope.tagName === "DIALOG") place(scope);
      });
    });

    // ---------- Left menu: closed (icons) or open (icons and names) ----------
    function sideButton() {
      var hit = null;
      document.querySelectorAll("[data-side-toggle]").forEach(function (b) { if (!hit && b.getClientRects().length) hit = b; });
      return hit;
    }
    function syncSide(focus) {
      applySide();
      document.querySelectorAll("[data-side-toggle]").forEach(function (b) { b.setAttribute("aria-expanded", String(side)); });
      var u = new URL(location.href);
      if (side) u.searchParams.set("side", "open"); else u.searchParams.delete("side");
      history.replaceState(null, "", here + u.search + u.hash);
      relink();
      if (focus) { var b = sideButton(); if (b) b.focus(); }
    }
    document.querySelectorAll("[data-side-toggle]").forEach(function (b) {
      b.setAttribute("aria-expanded", String(side));
      b.addEventListener("click", function () { side = !side; syncSide(true); announce(side ? "Menu expanded" : "Menu collapsed"); });
    });
    document.addEventListener("keydown", function (e) {
      if (document.querySelector("dialog[open]") || !sideButton()) return;
      // Ctrl or Cmd with B, the shortcut the app's sidebar component already has
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        var on = document.activeElement && document.activeElement.hasAttribute("data-side-toggle");
        side = !side; syncSide(on); announce(side ? "Menu expanded" : "Menu collapsed");
      } else if (e.key === "Escape" && side && sideOver.matches) { side = false; syncSide(true); }
    });
    // Where the open menu lies over the page, a click on the page closes it
    document.addEventListener("click", function (e) {
      if (!side || !sideOver.matches || e.target.closest(".rail, dialog")) return;
      side = false; syncSide(false);
    });

    // ---------- AI: this job's chat sheet ----------
    var aiEl = document.getElementById("ai");
    var aiDocked = window.matchMedia("(min-width: 1440px)");
    function aiButton() {
      var hit = null;
      document.querySelectorAll("[data-ai-toggle][aria-controls]").forEach(function (b) { if (!hit && b.getClientRects().length) hit = b; });
      return hit;
    }
    function syncAi(focus) {
      applyAi();
      document.querySelectorAll("[data-ai-toggle][aria-expanded]").forEach(function (b) { b.setAttribute("aria-expanded", String(ai)); });
      var u = new URL(location.href);
      if (ai) u.searchParams.set("ai", "1"); else u.searchParams.delete("ai");
      u.searchParams.delete("open");
      history.replaceState(null, "", here + u.search + u.hash);
      relink(); replaceOpen();
      if (!focus) return;
      if (ai) aiEl.querySelector("textarea").focus(); else { var b = aiButton(); if (b) b.focus(); }
    }
    if (aiEl) {
      document.querySelectorAll("[data-ai-toggle][aria-expanded]").forEach(function (b) { b.setAttribute("aria-expanded", String(ai)); });
      document.querySelectorAll("[data-ai-toggle]").forEach(function (b) {
        b.addEventListener("click", function () { ai = !ai; syncAi(true); announce(ai ? "AI chat opened" : "AI chat closed"); });
      });
      // Over the page (under 1440 wide) and on a phone it closes like any overlay: Escape, or a click on the page beside it.
      // Docked as a sheet of its own it stays until its button or its close is pressed.
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && ai && !aiDocked.matches && !(side && sideOver.matches) && !document.querySelector("dialog[open]")) { ai = false; syncAi(true); }
      });
      document.addEventListener("click", function (e) {
        if (!ai || aiDocked.matches || phone.matches) return;
        if (e.target.closest("#ai, [data-ai-toggle], dialog")) return;
        ai = false; syncAi(false);
      });
    } else if (ai) {
      // a page with no job chat (AI, Settings) drops the flag a link carried in
      ai = false; applyAi();
      var u0 = new URL(location.href); u0.searchParams.delete("ai");
      history.replaceState(null, "", here + u0.search + u0.hash); relink();
    }

    // The message box: Send is off while the box is empty; Enter sends, Shift+Enter adds a line.
    // Nothing is sent: the message shows as a bubble and a line says no reply will come.
    document.querySelectorAll("[data-composer]").forEach(function (f) {
      var t = f.querySelector("textarea"), send = f.querySelector('[type="submit"]'), line = f.querySelector("[data-sent]");
      function syncSend() { send.disabled = t.value.trim() === ""; }
      t.addEventListener("input", syncSend);
      t.addEventListener("keydown", function (e) {
        if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        if (!send.disabled) send.click();
      });
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var v = t.value.trim(); if (!v) return;
        var scope = f.closest(".ai, .convo"), turns = scope.querySelector("[data-turns]");
        var li = document.createElement("li"), p = document.createElement("p");
        li.className = "turn user"; p.textContent = v; li.appendChild(p);
        turns.appendChild(li); turns.hidden = false;
        scope.querySelectorAll("[data-empty], [data-not-drawn]").forEach(function (x) { x.hidden = true; });
        t.value = ""; syncSend();
        line.textContent = "Draft only: nothing was sent, so no reply comes."; line.hidden = false;
        li.scrollIntoView({ block: "nearest" });
      });
      syncSend();
    });
    // Helpful and Not helpful: one of the two at most, and a second press takes it back
    document.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-fb]") : null; if (!b) return;
      var was = b.getAttribute("aria-pressed") === "true";
      b.parentNode.querySelectorAll("[data-fb]").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
      b.setAttribute("aria-pressed", String(!was));
    });

    // ---------- AI page: every chat ----------
    var chat = document.querySelector("[data-chat]");
    if (chat) {
      var cturns = chat.querySelector("[data-turns]"), drawn = cturns.innerHTML;
      var cempty = chat.querySelector("[data-empty]"), cnone = chat.querySelector("[data-not-drawn]"), cctx = chat.querySelector(".ctx");
      function showChat(title, kind, btn) {
        chat.querySelectorAll(".tpick").forEach(function (b) { if (b === btn) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
        document.querySelectorAll("[data-convo-title]").forEach(function (s) { s.textContent = title; });
        cturns.innerHTML = kind === "job" ? drawn : ""; cturns.hidden = kind !== "job";
        cempty.hidden = kind !== "new"; cnone.hidden = kind !== "other"; cctx.hidden = kind !== "job";
        chat.querySelector("[data-sent]").hidden = true;
        chat.setAttribute("data-chat", "open");
      }
      chat.querySelectorAll(".tpick").forEach(function (b) {
        b.addEventListener("click", function () {
          showChat(b.textContent, b.getAttribute("data-thread") === "job" ? "job" : "other", b);
          if (phone.matches) chat.querySelector("[data-chat-back]").focus();
        });
      });
      chat.querySelector("[data-new-chat]").addEventListener("click", function () {
        showChat("New conversation", "new", null);
        chat.querySelector(".composer textarea").focus();
      });
      chat.querySelector("[data-chat-back]").addEventListener("click", function () {
        chat.setAttribute("data-chat", "");
        (chat.querySelector(".tpick[aria-current]") || chat.querySelector("[data-new-chat]")).focus();
      });
      if (params.get("chat")) chat.setAttribute("data-chat", "open");
    }

    // ---------- Quick form ----------
    var form = document.getElementById("dform");
    if (form) {
      var qlist = form.querySelector(".qlist");
      var fulist = form.querySelector(".fulist");
      var qtpl = document.getElementById("tpl-q");
      var qbank = document.getElementById("tpl-qbank");
      var futpl = document.getElementById("tpl-fu");
      var addFu = form.querySelector("[data-add-fu]");
      var limit = form.querySelector("[data-fu-limit]");
      var err = form.querySelector("[data-empty-error]");
      var n = 100;
      function wireRemove(scope) {
        scope.querySelectorAll("[data-remove]").forEach(function (b) {
          b.addEventListener("click", function () { b.closest("li").remove(); syncFu(); });
        });
      }
      function uniq(el) {
        n += 1;
        el.querySelectorAll("[id]").forEach(function (x) {
          var old = x.id, nu = old + "-" + n; x.id = nu;
          el.querySelectorAll('[for="' + old + '"]').forEach(function (l) { l.setAttribute("for", nu); });
          el.querySelectorAll('[aria-labelledby="' + old + '"]').forEach(function (l) { l.setAttribute("aria-labelledby", nu); });
        });
        el.querySelectorAll('input[type="radio"]').forEach(function (r) { r.name = r.name + "-" + n; });
      }
      function syncFu() {
        var count = fulist.querySelectorAll("li").length;
        addFu.disabled = count >= 6;
        limit.hidden = count < 6;
      }
      wireRemove(form);
      syncFu();
      form.querySelector("[data-add-q]").addEventListener("click", function () {
        var li = qtpl.content.firstElementChild.cloneNode(true); uniq(li); wireRemove(li);
        qlist.appendChild(li); li.querySelector("input").focus();
      });
      var pick = form.querySelector("[data-pick]");
      pick.addEventListener("change", function () {
        var v = pick.value.trim(); if (!v) return;
        var opt = Array.prototype.find.call(document.querySelectorAll("#bankq option"), function (o) { return o.value === v; });
        if (!opt) return;
        var li = qbank.content.firstElementChild.cloneNode(true); uniq(li); wireRemove(li);
        li.querySelector("b").textContent = v;
        li.querySelector(".qtext span").textContent = opt.getAttribute("data-where");
        qlist.appendChild(li); pick.value = "";
        li.querySelector('input[type="radio"]').focus();
      });
      addFu.addEventListener("click", function () {
        var li = futpl.content.firstElementChild.cloneNode(true); uniq(li); wireRemove(li);
        fulist.appendChild(li); syncFu(); li.querySelector("input").focus();
      });
      var file = form.querySelector('input[type="file"]');
      var notes = form.querySelector("#f-notes");
      var fileNote = form.querySelector("[data-file-note]");
      file.addEventListener("change", function () {
        var f = file.files[0]; if (!f) return;
        if (f.size > 1048576) { fileNote.textContent = f.name + " is over 1 MiB, the limit for text. Nothing was read."; fileNote.hidden = false; file.value = ""; return; }
        var r = new FileReader();
        r.onload = function () { notes.value = String(r.result); fileNote.textContent = "Read " + f.name + " into the box above."; fileNote.hidden = false; };
        r.readAsText(f);
      });
      if (params.get("empty")) {
        form.querySelectorAll('input[type="radio"]').forEach(function (r) { r.checked = false; });
        form.querySelectorAll('input:not([type="radio"]):not([type="file"]):not([data-keep]), textarea').forEach(function (i) { i.value = ""; });
        qlist.innerHTML = ""; fulist.innerHTML = ""; syncFu();
      }
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var filled = form.querySelector('input[type="radio"]:checked') || qlist.children.length ||
          Array.prototype.some.call(form.querySelectorAll('.fulist input:not([type="date"]), #f-said-next, #f-else, #f-notes'), function (i) { return i.value.trim() !== ""; });
        if (!filled) { err.hidden = false; err.focus(); return; }
        location.href = pageUrl("review.html");
      });
      form.addEventListener("input", function () { err.hidden = true; });
    }

    // ---------- Review rows ----------
    var rows = Array.prototype.slice.call(document.querySelectorAll(".row[data-state]"));
    var applyBtn = document.querySelector("[data-apply]");
    var barText = document.querySelector("[data-bar-text]");
    var needsStage = document.body.hasAttribute("data-needs-stage");
    var STATE_WORD = { pending: "Not decided", accepted: "Accepted", rejected: "Rejected" };
    function setState(row, s, edited) {
      row.setAttribute("data-state", s);
      var word = row.querySelector("[data-state-word]");
      if (word && STATE_WORD[s]) word.textContent = STATE_WORD[s];
      var acc = row.querySelector("[data-accept]"), rej = row.querySelector("[data-reject]");
      if (acc) acc.setAttribute("aria-pressed", String(s === "accepted"));
      if (rej) rej.setAttribute("aria-pressed", String(s === "rejected"));
      if (edited) {
        row.setAttribute("data-edited", "");
        var ew = row.querySelector("[data-edit-word]");
        if (ew) ew.textContent = "Edited";
      }
      sync();
    }
    // Accept and Reject are toggles: pressing the pressed one takes the decision back
    function toggle(row, s) { setState(row, row.getAttribute("data-state") === s ? "pending" : s); }
    function sync() {
      function count(s) { return rows.filter(function (r) { return r.getAttribute("data-state") === s; }).length; }
      var acc = count("accepted"), wait = count("pending"), rej = count("rejected");
      document.querySelectorAll(".group").forEach(function (g) {
        var b = g.querySelector("[data-accept-all]");
        if (b) b.disabled = !g.querySelector('.row[data-state="pending"]');
      });
      if (!applyBtn) return;
      applyBtn.textContent = acc === 1 ? "Apply 1 change" : "Apply " + acc + " changes";
      applyBtn.disabled = acc === 0 || (needsStage && !document.body.hasAttribute("data-stage-picked"));
      if (barText) {
        barText.innerHTML = needsStage && !document.body.hasAttribute("data-stage-picked")
          ? "<b>Pick the interview first.</b> Apply needs to know which stage this debrief is about."
          : "<b>" + acc + " accepted</b>, " + wait + " not decided" + (rej ? ", " + rej + " rejected and kept out" : "");
      }
    }
    rows.forEach(function (row) {
      var acc = row.querySelector("[data-accept]"), rej = row.querySelector("[data-reject]");
      var edit = row.querySelector("[data-edit]");
      if (acc) acc.addEventListener("click", function () { toggle(row, "accepted"); });
      if (rej) rej.addEventListener("click", function () { toggle(row, "rejected"); });
      if (edit) edit.addEventListener("click", function () { openEdit(row); });
      row.addEventListener("keydown", function (e) {
        var st = row.getAttribute("data-state");
        if (st === "applied" || st === "skipped" || e.target !== row || e.metaKey || e.ctrlKey || e.altKey) return;
        var k = e.key.toLowerCase();
        if (k === "a" && acc) { e.preventDefault(); toggle(row, "accepted"); }
        if (k === "r" && rej) { e.preventDefault(); toggle(row, "rejected"); }
        if (k === "e" && edit) { e.preventDefault(); openEdit(row); }
      });
    });
    document.querySelectorAll("[data-accept-all]").forEach(function (b) {
      b.addEventListener("click", function () {
        var g = b.closest(".group"), k = 0;
        g.querySelectorAll('.row[data-state="pending"]').forEach(function (r) { setState(r, "accepted"); k++; });
        announce(k === 1 ? "Accepted 1 suggestion" : "Accepted " + k + " suggestions");
      });
    });
    if (applyBtn) applyBtn.addEventListener("click", function () { location.href = pageUrl("applied.html"); });
    var done = document.querySelector("[data-done]");
    if (done) done.addEventListener("click", function () {
      var note = document.querySelector("[data-done-note]"); note.hidden = false;
    });

    // Edit dialog: shows the part for the row's kind
    var editDlg = document.getElementById("edit");
    var editing = null;
    function openEdit(row) {
      if (!editDlg) return;
      editing = row;
      var kind = row.getAttribute("data-kind");
      editDlg.querySelectorAll("[data-for-kind]").forEach(function (f) { f.hidden = f.getAttribute("data-for-kind") !== kind; });
      editDlg.querySelector("#edit-title").textContent = row.getAttribute("data-edit-title");
      var ask = row.getAttribute("data-ask");
      if (ask) editDlg.querySelector("#e-ask").textContent = ask;
      var nq = editDlg.querySelector("[data-newq]");
      if (nq) nq.hidden = kind !== "asked" || !row.hasAttribute("data-newq");
      var m = editDlg.querySelector("#e-match");
      if (m && row.getAttribute("data-match")) m.value = row.getAttribute("data-match");
      editDlg.showModal();
    }
    if (editDlg) {
      var match = editDlg.querySelector("#e-match");
      if (match) match.addEventListener("change", function () {
        editDlg.querySelector("[data-newq]").hidden = match.value !== "none";
      });
      editDlg.querySelector("form").addEventListener("submit", function (e) {
        e.preventDefault();
        if (editing) setState(editing, "accepted", true);
        editDlg.close();
        if (editing) { editing.focus(); announce("Saved your edit. Draft only: nothing was stored."); }
      });
    }

    // Delete dialog: says nothing happened
    var del = document.getElementById("delete");
    if (del) del.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault(); del.querySelector("[data-saved]").hidden = false; place(del);
    });

    // Which interview was this?
    var pickDlg = document.getElementById("which");
    if (pickDlg) pickDlg.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var c = pickDlg.querySelector("input:checked");
      if (!c) { pickDlg.querySelector("[data-pick-err]").hidden = false; place(pickDlg); return; }
      document.body.setAttribute("data-stage-picked", "");
      document.querySelector("[data-which-banner]").hidden = true;
      document.querySelectorAll("[data-stage-label]").forEach(function (s) { s.textContent = c.value; });
      document.querySelectorAll("[data-stage-picked-only]").forEach(function (s) { s.hidden = false; });
      pickDlg.close(); sync();
      announce("Set to " + c.value);
    });

    // Applied page: the variant with a skipped row
    if (params.get("skipped")) {
      document.querySelectorAll("[data-skip-variant]").forEach(function (el) { el.hidden = false; });
      document.querySelectorAll("[data-clean-variant]").forEach(function (el) { el.hidden = true; });
      var sk = document.querySelector("[data-skip-row]");
      if (sk) { sk.setAttribute("data-state", "skipped"); sk.querySelector("[data-state-word]").textContent = "Skipped: the bank was removed"; }
    }

    // Stage sheet open on load when asked
    if (params.get("sheet")) { var s = document.getElementById("stage"); if (s) s.showModal(); }
    // An overlay open on load when asked: ?open=delete, ?open=which, ?open=edit, ?open=account or ?open=thread-menu
    var want = params.get("open");
    if (want === "delete" || want === "which" || want === "edit" || want === "account" || want === "thread-menu") {
      (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () {
        if (want === "edit") { var first = document.querySelector(".row[data-state]"); if (first) openEdit(first); return; }
        var od = document.getElementById(want), ob = null;
        document.querySelectorAll("[data-open]").forEach(function (b) { if (!ob && b.getAttribute("data-open") === want && b.getClientRects().length) ob = b; });
        if (od && ob) openDialog(od, ob);
      });
    }
    sync();
  });
})();
