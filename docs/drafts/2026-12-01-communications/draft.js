// Draft only. Theme from ?theme=light|dark, else the system setting; the
// theme links keep the current page; message disclosure, row menus and the
// Add message dialog. Nothing is saved anywhere.
(function () {
  var params = new URLSearchParams(location.search);
  var asked = params.get("theme");
  var dark = asked ? asked === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");

  document.addEventListener("DOMContentLoaded", function () {
    var theme = dark ? "dark" : "light";
    document.querySelectorAll("[data-theme-link]").forEach(function (a) {
      var t = a.getAttribute("data-theme-link");
      if (t === theme) a.setAttribute("aria-current", "page");
      a.href = location.pathname.split("/").pop() + "?theme=" + t;
    });
    document.querySelectorAll("[data-page-link]").forEach(function (a) {
      a.href = a.getAttribute("data-page-link") + "?theme=" + theme;
      if (location.pathname.endsWith(a.getAttribute("data-page-link")) ||
          (a.getAttribute("data-page-link") === "index.html" && /\/$/.test(location.pathname))) {
        a.setAttribute("aria-current", "page");
      }
    });

    // A message opens from its row; the opened one shows its filing line and actions
    function setOpen(msg, open) {
      msg.classList.toggle("open", open);
      msg.querySelector("[data-toggle]").setAttribute("aria-expanded", String(open));
      msg.querySelector(".body").classList.toggle("clamp", !open);
      msg.querySelectorAll("[data-when-open]").forEach(function (el) { el.hidden = !open; });
    }
    document.querySelectorAll("[data-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var msg = btn.closest(".msg");
        setOpen(msg, !msg.classList.contains("open"));
      });
    });
    document.querySelectorAll("[data-close-msg]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var msg = btn.closest(".msg");
        setOpen(msg, false);
        msg.querySelector("[data-toggle]").focus();
      });
    });

    // Add message dialog
    var dlg = document.getElementById("add");
    document.querySelectorAll("[data-open-add]").forEach(function (b) {
      b.addEventListener("click", function () { dlg.showModal(); });
    });
    if (dlg) {
      dlg.querySelector("[data-close]").addEventListener("click", function () { dlg.close(); });
      dlg.querySelector("form").addEventListener("submit", function (e) {
        e.preventDefault();
        dlg.querySelector("[data-saved]").hidden = false;
      });
      dlg.addEventListener("close", function () { dlg.querySelector("[data-saved]").hidden = true; });
      dlg.querySelectorAll(".seg button").forEach(function (b) {
        b.addEventListener("click", function () {
          dlg.querySelectorAll(".seg button").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
        });
      });
    }
  });
})();
