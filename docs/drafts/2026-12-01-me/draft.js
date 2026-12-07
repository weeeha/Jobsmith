// Draft only. Theme from ?theme=light|dark, else the system setting. ?frame=1
// hides the draft note (the phone sheet uses it); ?sheet=more opens the phone
// More sheet. Wired: About's Edit, Add skill, Accept and Skip on proposed
// sections, the phone More button. Nothing is saved anywhere.
(function () {
  var params = new URLSearchParams(location.search);
  var root = document.documentElement;
  var asked = params.get("theme");
  var dark = asked ? asked === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  var theme = dark ? "dark" : "light";
  root.setAttribute("data-theme", theme);
  var framed = params.get("frame") === "1";
  if (framed) root.classList.add("framed");

  function pageUrl(file, extra) {
    var u = new URL(file, location.href);
    u.search = "";
    u.searchParams.set("theme", theme);
    if (framed) u.searchParams.set("frame", "1");
    if (extra) Object.keys(extra).forEach(function (k) { u.searchParams.set(k, extra[k]); });
    return u.pathname.split("/").pop() + u.search;
  }

  document.addEventListener("DOMContentLoaded", function () {
    // Links and frames only ever point at this draft's own pages, taken from
    // this list, so no text read from the page is written into a URL.
    var OWN = ["index.html", "index.html?sheet=more", "fill.html", "first-run.html", "gaps.html",
      "gaps-empty.html", "skills.html", "skills-empty.html", "phone.html"];
    function own(value) { var i = OWN.indexOf(value); return i < 0 ? null : OWN[i]; }
    var here = own(location.pathname.split("/").pop()) || "index.html";

    document.querySelectorAll("[data-theme-link]").forEach(function (a) {
      var t = a.getAttribute("data-theme-link") === "dark" ? "dark" : "light";
      if (t === theme) a.setAttribute("aria-current", "page");
      a.href = here + "?theme=" + t;
    });
    document.querySelectorAll("[data-page-link]").forEach(function (a) {
      var file = own(a.getAttribute("data-page-link"));
      if (!file) return;
      a.href = pageUrl(file);
      if (a.hasAttribute("data-mark") && file === here) a.setAttribute("aria-current", "page");
    });
    document.querySelectorAll("iframe[data-src]").forEach(function (f) {
      var src = own(f.getAttribute("data-src"));
      if (!src) return;
      var u = new URL(src, location.href);
      u.searchParams.set("theme", theme);
      u.searchParams.set("frame", "1");
      f.src = u.pathname.split("/").pop() + u.search;
    });

    // About: Edit turns the text into a field in place; Save keeps nothing
    document.querySelectorAll("[data-edit]").forEach(function (btn) {
      var card = btn.closest(".card");
      var view = card.querySelector("[data-view]");
      var form = card.querySelector("[data-form]");
      var note = card.querySelector("[data-saved]");
      btn.addEventListener("click", function () {
        view.hidden = true; form.hidden = false; btn.hidden = true;
        form.querySelector("textarea").focus();
      });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        note.textContent = "Draft only: nothing was saved.";
      });
      form.querySelector("[data-cancel]").addEventListener("click", function () {
        view.hidden = false; form.hidden = true; btn.hidden = false; note.textContent = "";
        btn.focus();
      });
    });

    // Skills: Add skill puts a chip in the group, outlined, for this visit only
    document.querySelectorAll("[data-add-skill]").forEach(function (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var input = form.querySelector("input");
        var name = input.value.trim();
        if (!name) { input.focus(); return; }
        var chip = document.createElement("li");
        chip.className = "chip new";
        chip.textContent = name;
        form.closest("li").querySelector(".chips").appendChild(chip);
        input.value = "";
        document.querySelector("[data-skill-note]").textContent = "Draft only: " + name + " was not saved.";
      });
    });

    // Fill from resume: Accept or Skip each proposed section
    function setState(card, state) {
      card.setAttribute("data-state", state);
      var label = card.querySelector("[data-state-label]");
      label.textContent = state === "accepted" ? "Accepted" : state === "skipped" ? "Skipped" : "Not checked yet";
      card.querySelector("[data-state-icon]").hidden = state !== "accepted";
      card.querySelector("[data-accept]").setAttribute("aria-pressed", String(state === "accepted"));
      card.querySelector("[data-skip]").setAttribute("aria-pressed", String(state === "skipped"));
      var left = document.querySelectorAll('.proposal[data-state="open"]').length;
      var count = document.querySelector("[data-left]");
      if (count) count.textContent = left === 0 ? "All sections checked." : left + (left === 1 ? " section" : " sections") + " left to check.";
    }
    document.querySelectorAll(".proposal").forEach(function (card) {
      card.querySelector("[data-accept]").addEventListener("click", function () {
        setState(card, card.getAttribute("data-state") === "accepted" ? "open" : "accepted");
      });
      card.querySelector("[data-skip]").addEventListener("click", function () {
        setState(card, card.getAttribute("data-state") === "skipped" ? "open" : "skipped");
      });
    });
    var all = document.querySelector("[data-accept-all]");
    if (all) all.addEventListener("click", function () {
      document.querySelectorAll(".proposal").forEach(function (c) { setState(c, "accepted"); });
      document.querySelector("[data-fill-note]").textContent = "Draft only: nothing was saved.";
    });

    // Phone: More opens the sheet that holds Me
    var sheet = document.getElementById("more");
    if (sheet) {
      var opener = document.querySelector("[data-open-more]");
      function show(open) {
        sheet.hidden = !open;
        if (opener) opener.setAttribute("aria-expanded", String(open));
        if (open) sheet.querySelector("a, button").focus();
      }
      if (params.get("sheet") === "more") show(true);
      if (opener) opener.addEventListener("click", function () { show(true); });
      sheet.addEventListener("click", function (e) { if (e.target === sheet) { show(false); opener && opener.focus(); } });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !sheet.hidden) { show(false); opener && opener.focus(); } });
    }
  });
})();
