// Draft only. Theme from ?theme=light|dark, else the system setting. ?frame=1
// hides the draft note (the phone sheet uses it). The recorder is real: it asks
// for the microphone, keeps the take in memory and drops it on leaving the page.
// ?bar=recording|ready draws that bar state without a microphone. Hear uses the
// browser's speech synthesis. Checks and Turn on save nothing.
(function () {
  var params = new URLSearchParams(location.search);
  var asked = params.get("theme");
  var dark = asked ? asked === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  var theme = dark ? "dark" : "light";
  var root = document.documentElement;
  root.setAttribute("data-theme", theme);
  if (params.get("frame") === "1") root.classList.add("framed");

  // Made-up words for the demo; the build reads them from the user's speaking sheet.
  var WORDS = [
    { w: "analytics", s: ["an", "a", "LYT", "ics"], n: "" },
    { w: "hierarchy", s: ["HI", "er", "ar", "chy"], n: "Four beats, not three." },
    { w: "iterate", s: ["IT", "er", "ate"], n: "" },
    { w: "stakeholder", s: ["STAKE", "hold", "er"], n: "The second half is quick and light." },
    { w: "facilitate", s: ["fa", "CIL", "i", "tate"], n: "" },
    { w: "prototype", s: ["PRO", "to", "type"], n: "" },
    { w: "comparable", s: ["COM", "pa", "ra", "ble"], n: "Stress the start, not the middle." },
    { w: "determine", s: ["de", "TER", "mine"], n: "The end rhymes with \"in\", not with \"mine\"." },
    { w: "component", s: ["com", "PO", "nent"], n: "" },
    { w: "colleague", s: ["COL", "league"], n: "Two beats." },
    { w: "consistent", s: ["con", "SIS", "tent"], n: "" },
    { w: "priority", s: ["pri", "OR", "i", "ty"], n: "" },
    { w: "infrastructure", s: ["IN", "fra", "struc", "ture"], n: "" },
    { w: "suite", s: ["SUITE"], n: "Sounds like \"sweet\"." },
  ];
  var clean = { hierarchy: true, stakeholder: true, prototype: true, component: true, infrastructure: true };

  function stressHtml(parts) {
    return parts.map(function (p) {
      return p === p.toUpperCase() ? "<b>" + p.toLowerCase() + "</b>" : p;
    }).join("-");
  }
  function withTheme(href) {
    if (!href || /^(https?:|#|mailto:)/.test(href)) return href;
    var u = new URL(href, location.href);
    u.searchParams.set("theme", theme);
    if (root.classList.contains("framed")) u.searchParams.set("frame", "1");
    return u.pathname.split("/").pop() + u.search;
  }

  document.addEventListener("DOMContentLoaded", function () {
    // Draft switches and every local link keep the theme
    document.querySelectorAll("[data-theme-link]").forEach(function (a) {
      var t = a.getAttribute("data-theme-link");
      if (t === theme) a.setAttribute("aria-current", "page");
      var u = new URL(location.href);
      u.searchParams.set("theme", t);
      a.href = u.pathname.split("/").pop() + u.search;
    });
    document.querySelectorAll("a[href$='.html'], a[href*='.html?']").forEach(function (a) {
      a.setAttribute("href", withTheme(a.getAttribute("href")));
    });
    document.querySelectorAll("[data-screen]").forEach(function (a) {
      if (a.getAttribute("data-screen") === document.body.getAttribute("data-screen")) a.setAttribute("aria-current", "page");
    });
    // Frames only ever point at this draft's own screens, taken from
    // this list, so no text read from the page is written into a URL.
    var FRAMES = ["index.html", "off.html", "one.html?i=4&bar=ready", "words.html"];
    document.querySelectorAll("iframe[data-src]").forEach(function (f) {
      var i = FRAMES.indexOf(f.getAttribute("data-src"));
      if (i < 0) return;
      var src = FRAMES[i];
      f.src = src + (src.indexOf("?") < 0 ? "?" : "&") + "frame=1&theme=" + theme;
    });

    // Hear: the browser's own voice
    var synth = "speechSynthesis" in window ? window.speechSynthesis : null;
    function hear(text) {
      if (!synth) return;
      synth.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US";
      u.rate = 0.9;
      synth.speak(u);
    }
    document.querySelectorAll("[data-hear]").forEach(function (b) {
      if (!synth) { b.disabled = true; b.title = "This browser has no voice to read with."; }
      b.addEventListener("click", function () { hear(b.getAttribute("data-hear")); });
    });

    // Words list: checks update the count (nothing is saved)
    var countEl = document.querySelector("[data-clean-count]");
    function recount() {
      if (!countEl) return;
      countEl.textContent = String(document.querySelectorAll(".list input[type=checkbox]:checked").length);
    }
    document.querySelectorAll(".list input[type=checkbox]").forEach(function (c) {
      c.addEventListener("change", recount);
    });
    if (params.get("state") === "empty") {
      document.querySelectorAll("[data-when-full]").forEach(function (el) { el.hidden = true; });
      document.querySelectorAll("[data-when-empty]").forEach(function (el) { el.hidden = false; });
      // Nothing to practise, so no recorder bar
      document.querySelectorAll("[data-recbar]").forEach(function (el) { el.hidden = true; });
      document.body.classList.remove("has-bar");
    }
    var shuffleList = document.querySelector("[data-shuffle-list]");
    if (shuffleList) {
      shuffleList.addEventListener("click", function () {
        var ul = document.querySelector(".list");
        var items = Array.prototype.slice.call(ul.children);
        for (var i = items.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var t = items[i]; items[i] = items[j]; items[j] = t;
        }
        items.forEach(function (li) { ul.appendChild(li); });
      });
    }

    // One at a time: arrows, swipe, Shuffle, the clean-take toggle
    var stage = document.querySelector("[data-one]");
    var showOne = null;
    if (stage) {
      var order = WORDS.map(function (_, i) { return i; });
      var at = Math.max(0, Math.min(WORDS.length - 1, (parseInt(params.get("i") || "4", 10) || 4) - 1));
      var big = stage.querySelector("[data-big]");
      var stress = stage.querySelector("[data-stress]");
      var note = stage.querySelector("[data-note]");
      var hearBtn = stage.querySelector("[data-hear-one]");
      var cleanBtn = stage.querySelector("[data-clean-one]");
      var pos = document.querySelector("[data-pos]");
      var live = document.querySelector("[data-live]");
      function show(announce) {
        var w = WORDS[order[at]];
        big.textContent = w.w;
        stress.innerHTML = stressHtml(w.s);
        note.textContent = w.n;
        note.hidden = !w.n;
        hearBtn.setAttribute("aria-label", "Hear " + w.w);
        cleanBtn.setAttribute("aria-pressed", String(!!clean[w.w]));
        pos.textContent = (at + 1) + " of " + WORDS.length;
        if (announce) live.textContent = w.w + ", " + (at + 1) + " of " + WORDS.length;
        resetTake();
      }
      showOne = show;
      function go(d) { at = (at + d + WORDS.length) % WORDS.length; show(true); }
      document.querySelectorAll("[data-prev]").forEach(function (b) { b.addEventListener("click", function () { go(-1); }); });
      document.querySelectorAll("[data-next]").forEach(function (b) { b.addEventListener("click", function () { go(1); }); });
      hearBtn.addEventListener("click", function () { hear(WORDS[order[at]].w); });
      if (!synth) hearBtn.disabled = true;
      cleanBtn.addEventListener("click", function () {
        var w = WORDS[order[at]].w;
        clean[w] = !clean[w];
        cleanBtn.setAttribute("aria-pressed", String(clean[w]));
      });
      document.querySelector("[data-shuffle-one]").addEventListener("click", function () {
        for (var i = order.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var t = order[i]; order[i] = order[j]; order[j] = t;
        }
        at = 0;
        show(true);
      });
      document.addEventListener("keydown", function (e) {
        if (e.target.closest("input, textarea, select")) return;
        if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
        if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
      });
      var x0 = null;
      stage.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
      stage.addEventListener("touchend", function (e) {
        if (x0 === null) return;
        var dx = e.changedTouches[0].clientX - x0;
        x0 = null;
        if (Math.abs(dx) > 48) go(dx < 0 ? 1 : -1);
      });
    }

    // Record, Stop, Play. Real recorder; the take lives in memory only.
    var bar = document.querySelector("[data-recbar]");
    var resetTake = function () {};
    if (bar) {
      var timer = bar.querySelector("[data-timer]");
      var status = bar.querySelector("[data-status]");
      var dot = bar.querySelector(".live");
      var rec = bar.querySelector("[data-rec]");
      var stop = bar.querySelector("[data-stop]");
      var play = bar.querySelector("[data-play]");
      var recLabel = rec.querySelector("[data-rec-label]");
      var mediaRecorder = null, stream = null, chunks = [], url = null, audio = null, started = 0, tick = null, takeSecs = 0;
      var canRecord = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

      function fmt(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
      function setState(state, secs) {
        dot.hidden = state !== "recording";
        rec.disabled = state === "recording";
        stop.disabled = state !== "recording" && state !== "playing";
        play.disabled = state !== "ready";
        recLabel.textContent = state === "ready" || state === "playing" ? "Record again" : "Record";
        // One filled control: Record at rest, Stop while it is the way out
        var stopFirst = state === "recording" || state === "playing";
        rec.classList.toggle("primary", !stopFirst);
        stop.classList.toggle("primary", stopFirst);
        if (state === "idle") { timer.textContent = "0:00"; status.textContent = "No take yet"; }
        if (state === "recording") status.textContent = "Recording";
        if (state === "ready") { timer.textContent = fmt(secs); status.textContent = "Take ready"; }
        if (state === "playing") status.textContent = "Playing";
        if (state === "blocked") { timer.textContent = "0:00"; status.textContent = "This browser cannot record here"; rec.disabled = true; }
      }
      function stopTick() { if (tick) { clearInterval(tick); tick = null; } }
      function startTick() {
        stopTick();
        tick = setInterval(function () {
          if (document.hidden) return;
          timer.textContent = fmt((Date.now() - started) / 1000);
        }, 250);
      }
      function drop() {
        if (audio) { audio.pause(); audio = null; }
        if (url) { URL.revokeObjectURL(url); url = null; }
      }
      resetTake = function () {
        if (mediaRecorder && mediaRecorder.state === "recording") return;
        drop();
        setState(canRecord ? "idle" : "blocked");
      };
      rec.addEventListener("click", function () {
        drop();
        navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
          stream = s;
          chunks = [];
          mediaRecorder = new MediaRecorder(s);
          mediaRecorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          mediaRecorder.onstop = function () {
            stopTick();
            takeSecs = (Date.now() - started) / 1000;
            stream.getTracks().forEach(function (t) { t.stop(); });
            url = URL.createObjectURL(new Blob(chunks, { type: mediaRecorder.mimeType }));
            setState("ready", takeSecs);
          };
          started = Date.now();
          mediaRecorder.start();
          setState("recording");
          startTick();
        }).catch(function () {
          setState("idle");
          status.textContent = "Microphone not allowed. Allow it in the browser to record.";
        });
      });
      stop.addEventListener("click", function () {
        if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
        else if (audio) { audio.pause(); audio.currentTime = 0; setState("ready", takeSecs); }
      });
      play.addEventListener("click", function () {
        if (!url) return;
        audio = new Audio(url);
        audio.onended = function () { setState("ready", takeSecs); };
        audio.play();
        setState("playing");
      });
      window.addEventListener("pagehide", function () { stopTick(); drop(); if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); });

      if (showOne) showOne(false);
      var forced = params.get("bar");
      if (forced === "recording") { setState("recording"); timer.textContent = "0:07"; }
      else if (forced === "ready") { setState("ready", 14); }
      else setState(canRecord ? "idle" : "blocked");
    }

    // Module off: Turn on posts nowhere in the draft
    var turnOn = document.querySelector("[data-turn-on]");
    if (turnOn) {
      turnOn.addEventListener("click", function () {
        document.querySelector("[data-turned]").hidden = false;
      });
    }
  });
})();
