// Draft only. Theme from ?theme=light|dark, else the system setting; page links
// keep the theme; a click anywhere on a card opens the job; a map pin or the
// Remote button filters the list beside it. Nothing is saved anywhere.
(function () {
  var params = new URLSearchParams(location.search);
  var asked = params.get("theme");
  var dark = asked ? asked === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");

  document.addEventListener("DOMContentLoaded", function () {
    var theme = dark ? "dark" : "light";
    // Links only ever point at this draft's own pages, taken from this list.
    var PAGES = ["index.html", "job.html", "map.html"];
    var here = PAGES[PAGES.indexOf(location.pathname.split("/").pop())] || "";
    document.querySelectorAll("[data-theme-link]").forEach(function (a) {
      var t = a.getAttribute("data-theme-link") === "dark" ? "dark" : "light";
      if (t === theme) a.setAttribute("aria-current", "page");
      a.href = here + "?theme=" + t;
    });
    document.querySelectorAll("[data-page-link]").forEach(function (a) {
      var i = PAGES.indexOf(a.getAttribute("data-page-link"));
      if (i < 0) return;
      var file = PAGES[i];
      a.href = file + "?theme=" + theme;
      var onPage = location.pathname.endsWith(file) ||
        (file === "index.html" && /\/$/.test(location.pathname));
      if (onPage && !a.classList.contains("stretch") && !a.hasAttribute("aria-pressed")) {
        a.setAttribute("aria-current", "page");
      }
    });

    // Draft buttons do nothing; stop them from opening the card under them
    document.querySelectorAll(".card .acts button, .card .who a").forEach(function (el) {
      el.addEventListener("click", function (e) { e.stopPropagation(); if (el.tagName === "BUTTON") e.preventDefault(); });
    });

    // Map: a pin or the Remote button filters the list; pressing it again clears
    var list = document.getElementById("maplist");
    if (!list) return;
    var toggles = document.querySelectorAll(".pin, .remote");
    function pick(city) {
      toggles.forEach(function (t) { t.setAttribute("aria-pressed", String(t.getAttribute("data-city") === city)); });
      list.querySelectorAll(".card").forEach(function (c) {
        c.classList.toggle("dim", city !== "" && c.getAttribute("data-city") !== city);
      });
    }
    toggles.forEach(function (t) {
      function go() { pick(t.getAttribute("aria-pressed") === "true" ? "" : t.getAttribute("data-city")); }
      t.addEventListener("click", go);
      t.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  });
})();
