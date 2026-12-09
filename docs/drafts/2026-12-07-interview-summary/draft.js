// Draft only. Theme and state come from the query string (?theme=light|dark,
// ?state=script|form). A time in the summary jumps to its place in the
// transcript; the search box filters transcript passages. Nothing is saved.
(function () {
  var params = new URLSearchParams(location.search);
  var asked = params.get("theme");
  var dark = asked ? asked === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  var theme = dark ? "dark" : "light";
  var STATES = ["script", "form", "before"];
  var state = STATES[Math.max(0, STATES.indexOf(params.get("state")))];
  var TABS = ["summary", "prep", "notes", "changes"];
  var tab = TABS[TABS.indexOf(params.get("tab"))] || (state === "before" ? "prep" : "summary");
  document.documentElement.setAttribute("data-theme", theme);

  document.addEventListener("DOMContentLoaded", function () {
    document.body.setAttribute("data-state", state);
    document.body.setAttribute("data-view", "summary");
    document.body.setAttribute("data-tab", tab);

    function link(t, s, tb) { return "index.html?theme=" + t + "&state=" + s + (tb ? "&tab=" + tb : ""); }
    document.querySelectorAll("[data-theme-link]").forEach(function (a) {
      var t = a.getAttribute("data-theme-link") === "dark" ? "dark" : "light";
      if (t === theme) a.setAttribute("aria-current", "page");
      a.href = link(t, state, tab);
    });
    document.querySelectorAll("[data-state-link]").forEach(function (a) {
      var s = STATES[Math.max(0, STATES.indexOf(a.getAttribute("data-state-link")))];
      if (s === state) a.setAttribute("aria-current", "page");
      a.href = link(theme, s);
    });

    document.querySelectorAll("[data-tab-link]").forEach(function (a) {
      var tb = TABS[Math.max(0, TABS.indexOf(a.getAttribute("data-tab-link")))];
      if (tb === tab && a.parentElement.classList.contains("tabs")) a.setAttribute("aria-current", "page");
      a.href = link(theme, state, tb);
    });

    // Changes: Accept or Reject a row, and the bar counts what Apply would write
    var rows = document.querySelectorAll(".chg");
    var applyCount = document.getElementById("applycount");
    var apply = document.getElementById("apply");
    function tally() {
      var yes = 0, open = 0;
      rows.forEach(function (r) {
        var d = r.getAttribute("data-decision");
        if (d === "accept") yes += 1;
        if (!d) open += 1;
      });
      applyCount.textContent = yes + " accepted, " + open + " to decide";
      apply.textContent = "Apply " + yes + (yes === 1 ? " change" : " changes");
      apply.disabled = yes === 0;
    }
    rows.forEach(function (r) {
      r.querySelectorAll("[data-decide]").forEach(function (b) {
        b.addEventListener("click", function () {
          var d = b.getAttribute("data-decide");
          var next = r.getAttribute("data-decision") === d ? "" : d;
          if (next) r.setAttribute("data-decision", next); else r.removeAttribute("data-decision");
          r.querySelectorAll("[data-decide]").forEach(function (x) {
            x.setAttribute("aria-pressed", String(x.getAttribute("data-decide") === next));
          });
          tally();
        });
      });
    });

    // Phone and tablet: one column, switched between summary and transcript
    var viewButtons = document.querySelectorAll("[data-view-button]");
    function show(view) {
      document.body.setAttribute("data-view", view);
      viewButtons.forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-view-button") === view));
      });
    }
    viewButtons.forEach(function (b) {
      b.addEventListener("click", function () { show(b.getAttribute("data-view-button")); });
    });

    var script = document.getElementById("script");
    var search = document.getElementById("find");
    var found = document.getElementById("found");
    var passages = script ? Array.prototype.slice.call(script.querySelectorAll("li")) : [];

    function filter() {
      var q = search.value.trim().toLowerCase();
      var n = 0;
      passages.forEach(function (li) {
        var match = q === "" || li.textContent.toLowerCase().indexOf(q) >= 0;
        li.hidden = !match;
        if (match) n += 1;
      });
      found.textContent = q === "" ? "" : n + " of " + passages.length + " passages";
    }
    if (search) search.addEventListener("input", filter);

    document.querySelectorAll("button.t").forEach(function (b) {
      b.addEventListener("click", function () {
        var target = document.getElementById("t-" + b.getAttribute("data-t"));
        if (!target) return;
        if (search.value !== "") { search.value = ""; filter(); }
        show("transcript");
        passages.forEach(function (li) { li.classList.remove("hit"); });
        target.classList.add("hit");
        // Desktop: move only the transcript panel. One column: move the page.
        if (script.scrollHeight > script.clientHeight + 1) {
          script.scrollTop = target.offsetTop - (script.clientHeight - target.offsetHeight) / 2;
        } else {
          target.scrollIntoView({ block: "center" });
        }
      });
    });
  });
})();
