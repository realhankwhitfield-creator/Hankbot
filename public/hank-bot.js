/* Mini Hank Whitfield helper (v39: greeting-to-intro pause is 1.1s from when the greeting audio actually stops, and is one-shot so iOS WebKit cannot start the page intro early; v38: hide mic only on desktop Brave/Edge, restore on phones/tablets; Kokoro clips for the no-mic greeting; 900ms pause after greeting before page pitch; greeting status bar; v37: Get Grok Bot two weeks for free on referral buttons; offer button under HankBot reader; reader speaks a one-time offer line after a Grok-topic section using the browser voice; v36: recognition.start() runs in the mic-tap handler with one listening session per tap; hide the mic button on Brave and Edge; speech-service failures get a type-instead message and the question box is focused; v30: mic permission stream is released before speech recognition starts, so recognition owns the microphone again like v21; listening keeps restarting when Hank is muted; Get Grok Bot button in the popup on every page; v21: live mic bar always stops listening; Kokoro "Hankbot" voice MP3s for fixed lines; speechSynthesis watchdog so a silent desktop voice cannot freeze the panel; v20: panel face inside the header; compact Get Grok CTA; no scroll-jump; greeting waits for a real gesture; clickable corner face; wording and mic/'read the page' fixes; v19: fade on-page face when the pop-up opens; v17: optional in-popup Get Grok Bot button; v16: on every page, starts closed, page-aware answers; animated white-face avatar).
   Questions go to chat.php (mock mode if no API key). Pitch reading is local. */
(function () {
  "use strict";

  var REFERRAL = "https://grok.com/refer/bot?code=YOUR_REFERRAL_CODE";
  /* v30: the red Get Grok Bot button shows inside the popup on every page (a page can opt out with <body data-hankbot-grok="off">) */
  var GROK_IN_POPUP = false; /* set in build() so <body data-hankbot-grok="popup"> is always seen */
  var AVATAR_SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"hank-bot-face\" viewBox=\"0 0 120 150\" role=\"img\" aria-hidden=\"true\" focusable=\"false\">\n  <title>Hankbot</title>\n  <ellipse class=\"hank-bot-avatar-glow\" cx=\"60\" cy=\"110\" rx=\"44\" ry=\"42\" fill=\"#d39b2a\"/>\n  <!-- Head is only the portion BELOW the brim \u2014 nothing pokes up above the hat. -->\n  <path fill=\"#151c28\" stroke=\"#0c1118\" stroke-width=\"1.2\" d=\"M27 97 A 34 35.5 0 1 0 93 97 Z\"/>\n  <!-- sheen on the visible face, under the brim -->\n  <ellipse cx=\"46\" cy=\"112\" rx=\"12\" ry=\"10\" fill=\"#2c3d55\" opacity=\".4\"/>\n  <!-- soft visor across the eye line -->\n  <path class=\"hank-bot-visor\" fill=\"#1f3a5f\" opacity=\".45\" d=\"M29 102c3-6 16-11 31-11s28 5 31 11c-2 7-16 12-31 12S31 109 29 102z\"/>\n  <path fill=\"#8fa6c4\" opacity=\".2\" d=\"M36 103c6-5 14-7 24-7 2 3 2 7 1 11H44c-3-2-6-3-8-4z\"/>\n  <!-- glowing eyes, just under the brim -->\n  <g class=\"hank-bot-eyes\">\n    <ellipse class=\"hank-bot-eye-glow\" cx=\"46.5\" cy=\"110\" rx=\"11\" ry=\"7.5\" fill=\"#f1d99a\" opacity=\".35\"/>\n    <ellipse class=\"hank-bot-eye-glow\" cx=\"73.5\" cy=\"110\" rx=\"11\" ry=\"7.5\" fill=\"#f1d99a\" opacity=\".35\"/>\n    <g class=\"hank-bot-pupils\">\n      <ellipse cx=\"46.5\" cy=\"110\" rx=\"7.6\" ry=\"4.3\" fill=\"#fff6d6\"/>\n      <ellipse cx=\"73.5\" cy=\"110\" rx=\"7.6\" ry=\"4.3\" fill=\"#fff6d6\"/>\n      <circle cx=\"46.5\" cy=\"110\" r=\"2.15\" fill=\"#fffef8\"/>\n      <circle cx=\"73.5\" cy=\"110\" r=\"2.15\" fill=\"#fffef8\"/>\n    </g>\n    <g class=\"hank-bot-lids\">\n      <ellipse cx=\"46.5\" cy=\"110\" rx=\"9\" ry=\"6.2\" fill=\"#151c28\"/>\n      <ellipse cx=\"73.5\" cy=\"110\" rx=\"9\" ry=\"6.2\" fill=\"#151c28\"/>\n    </g>\n  </g>\n  <!-- Fedora IN FRONT, brim low over the eyes, fused \u2014 no head above the hat -->\n  <path fill=\"#3a261c\" d=\"M13 96c5-8 89-8 94 0-4 6-22 11-47 11S17 102 13 96z\"/>\n  <path fill=\"#5c3f2c\" d=\"M35 93c-1-14 6-28 17-34 3-2 6-2 8 0l3 6 2 3 2-3 3-6c2-2 5-2 8 0 11 6 18 20 17 34v3H35v-3z\"/>\n  <path fill=\"#7a5842\" opacity=\".45\" d=\"M44 63c5-6 10-8 16-7 1 7 2 16 1 28H54c-3-10-6-16-10-21z\"/>\n  <path fill=\"none\" stroke=\"#3d291e\" stroke-width=\"1.6\" stroke-linecap=\"round\" d=\"M60 61c-4 8-5 18-4 30\"/>\n  <path fill=\"none\" stroke=\"#3d291e\" stroke-width=\"1.2\" stroke-linecap=\"round\" opacity=\".7\" d=\"M60 61c4 8 5 18 4 30\"/>\n  <path fill=\"#1c1a18\" d=\"M35 82q25 4 50 0v7q-25 4-50 0z\"/>\n  <path fill=\"#6a4a36\" d=\"M11 97c16-8 82-8 98 0-16 5.5-82 5.5-98 0z\"/>\n  <path fill=\"#4c3426\" opacity=\".3\" d=\"M18 98c14-3 70-3 84 0-16 2-70 2-84 0z\"/>\n</svg>";
  /* v15: the avatar is the animated white-face Hankbot (js/hankbot-anim.js mounts into this span).
     The old dark AVATAR_SVG above is kept only as a fallback if hankbot-anim.js is missing. */
  var ANIM_FACE = (document.querySelector('script[src*="hankbot-anim.js"]')) ? '<span class="hankbot-anim" data-hankbot></span>' : AVATAR_SVG;
  var GREETING_TEXT =
    "Hi, this is Hankbot. Welcome to Hank's page. I am an interactive bot. I can show you around the site. Ask me any questions that you like. You just have to give access to your microphone so that I can hear when you're talking to me. For example, I can answer questions about anything on the site. But if you want a deeper version of Grok Bot, check the link below and you can install Grok Bot yourself.";
  var TYPE_HINT = "You can type your question below.";
  var GREETING_TEXT_NO_MIC =
    "Hi, this is Hankbot. Welcome to Hank's page. I am an interactive bot. I can show you around the site. Ask me any questions that you like. You can type your question in the box. For example, I can answer questions about anything on the site. But if you want a deeper version of Grok Bot, check the link below and you can install Grok Bot yourself.";
  var MUTE_KEY = "hankBotMute";
  var GREETED_KEY = "hankBotGreeted";
  var SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  var hasMicApi = !!SpeechRec && !!(window.isSecureContext || location.hostname === "localhost" || location.hostname === "127.0.0.1");
  /* Brave exposes webkitSpeechRecognition but does not use Google's cloud speech
     service, so start() typically fails with "network" or "service-not-allowed"
     even after the mic is allowed. Detect via the official Brave API (a Promise).
     v38: hide the mic only on desktop Brave and Edge. Phones and tablets keep the
     mic (iOS Brave/Edge use Apple's recognition; Android Brave showed the mic
     before v=35, and speech-service failures still get the type-instead fallback). */
  var isBrave = false;
  (function detectBrave() {
    try {
      if (navigator.brave && typeof navigator.brave.isBrave === "function") {
        var p = navigator.brave.isBrave();
        if (p && typeof p.then === "function") {
          p.then(function (ok) { isBrave = !!ok; if (hideMicForBrowser()) hideMicButtons(); }).catch(function () {});
        } else {
          isBrave = !!p;
        }
      }
    } catch (e) {}
  })();
  function looksLikeBrave() {
    if (isBrave) return true;
    try { return !!(navigator.brave && navigator.brave.isBrave); } catch (e) { return false; }
  }
  /* Desktop Edge uses "Edg/"; Android Edge "EdgA/"; iOS Edge "EdgiOS/". Chrome's UA has no Edg. */
  function looksLikeEdge() {
    try { return /Edg\/|EdgA\/|EdgiOS\//.test(navigator.userAgent || ""); } catch (e) { return false; }
  }
  function isMobileOrTablet() {
    try {
      var ua = navigator.userAgent || "";
      if (/iPhone|iPad|iPod/i.test(ua)) return true;
      if ((navigator.platform === "MacIntel" || /Macintosh/.test(ua)) && (navigator.maxTouchPoints || 0) > 1) return true;
      if (/Android/i.test(ua)) return true;
      if (/\bMobi/i.test(ua)) return true;
      return false;
    } catch (e) { return false; }
  }
  function hideMicForBrowser() {
    if (isMobileOrTablet()) return false;
    return looksLikeBrave() || looksLikeEdge();
  }
  function greetingText() {
    return hideMicForBrowser() ? GREETING_TEXT_NO_MIC : GREETING_TEXT;
  }
  function hideMicButtons() {
    if (micCta) {
      micCta.hidden = true;
      micCta.style.display = "none";
      micCta.setAttribute("aria-hidden", "true");
    }
    if (micTiny) {
      micTiny.hidden = true;
      micTiny.style.display = "none";
      micTiny.setAttribute("aria-hidden", "true");
    }
    if (noMicNote) noMicNote.hidden = false;
    try { if (document.body) document.body.classList.remove("hank-bot-has-mic"); } catch (e) {}
    if (root) {
      var greet = root.querySelector("#hank-bot-greeting");
      if (greet && /microphone/i.test(greet.textContent || "")) {
        greet.innerHTML = "<p>" + escapeHtml(GREETING_TEXT_NO_MIC) + "</p>";
      }
    }
  }


  var root, logEl, hintEl, inputEl, muteBtn, stopBtn, micCta, micTiny, noMicNote;
  var muted = false;
  var speaking = false;
  var queue = [];
  var recognition = null;
  var wantListen = false;
  var restartTimer = null;
  var gestureUnlocked = false;
  var autoReadStarted = false;
  var greetingLeft = 0;
  var PAGE_FACE_HIDE = "hank-bot-hide-page-face";
  var PAGE_FACE_FADE_MS = 350;
  var pageFaceTimer = null;
  /* v21: pre-rendered Kokoro "Hankbot" voice clips (bm_daniel 0.5 + am_michael 0.5, en-us, speed 0.95), matched by exact spoken text. */
  var HANK_AUDIO_VERSION = "24";
  /* Pre-rendered voice clips are not included in this repo (see README). Map exact spoken text -> "file.mp3"
     and put the files in audio/hankbot/ to enable them. With an empty map the widget uses the browser voice where it can. */
  var HANK_AUDIO = {};
  /* v26: spoken when the top-left HankBot reader head is clicked (Kokoro "Hankbot" voice). Does not open the helper. */
  var currentSpeakText = "";
  var recogRunning = false;
  var micStartTimer = null;
  var micRetried = false;
  /* v28: Switch ON starts the reader: this intro, then the page, then outro, only in Kokoro
     "Hankbot" voice mp3s. It never uses the browser voice and never opens the helper popup.
     A head click (when the reader is not already running) plays only READER_HEAD_LINE, then stops.
     It does not turn the switch on, does not start the page read, and does not open the popup. */
  var READER_INTRO = "Hi, I'm Hankbot Page Reader. Click turn me on and I'll read the page for you.";
  var READER_OUTRO = "Need extra help? Click on the Hankbot helper.";
  var READER_HEAD_LINE = "Hi, I'm Hankbot page reader. Turn me on and I'll read the page for you.";
  var readerActive = false;
  var headLinePlaying = false;
  var READER_LINE = "Hi, I'm HankBot page reader. Click turn me on and I'll read the page for you.";
  var READER_GROK_PITCH = "By the way, you can get Grok Bot two weeks for free with the button just below.";
  var READER_GROK_TOPIC = /\b(grok bot|grok|ai helper|ai help|artificial intelligence)\b/i;
  var hankAudioEl = null;
  var clipSeq = 0; /* v26: bumps on every new clip/stop so late callbacks from an older play() are ignored */
  var hankAudioUnlocked = false;
  var speakWatch = null;
  var speakNextTimer = null;
  var greetingHoldUntil = 0;
  var clipAdvanceSeq = 0;
  var GREETING_PAUSE_MS = 1100;
  var usingHankAudio = false;
  var micStream = null;

  function audioUrl(file) {
    var base = (typeof URL_BASE === "string" ? URL_BASE : "") + "audio/hankbot/";
    return base + file + "?v=" + HANK_AUDIO_VERSION;
  }
  function logSpeak(source, text, url) {
    try {
      window.__hankSpeakLog = window.__hankSpeakLog || [];
      window.__hankSpeakLog.push({ source: source, text: text, url: url || "", t: Date.now() });
    } catch (e) {}
  }
  function clipForText(text) {
    if (!text || !HANK_AUDIO) return null;
    if (HANK_AUDIO[text]) return HANK_AUDIO[text];
    var t = String(text).replace(/\s+/g, " ").trim();
    return HANK_AUDIO[t] || null;
  }
  function ensureHankAudio() {
    if (!hankAudioEl) hankAudioEl = new Audio();
    try {
      hankAudioEl.setAttribute("playsinline", "true");
      hankAudioEl.playsInline = true;
      hankAudioEl.preload = "auto";
    } catch (e) {}
    return hankAudioEl;
  }
  function unlockHankAudio() {
    if (hankAudioUnlocked) return;
    if (!Object.keys(HANK_AUDIO).length) { hankAudioUnlocked = true; return; } /* no clips shipped, nothing to unlock */
    try {
      ensureHankAudio();
      hankAudioEl.preload = "auto";
      hankAudioEl.src = audioUrl("silence.mp3");
      var p = hankAudioEl.play();
      if (p && p.then) {
        var unlockSeq = clipSeq;
        p.then(function () {
          hankAudioUnlocked = true;
          /* v26: only pause if the silent clip is still the one loaded. Before, this
             late callback could land after the greeting had started on the same
             element and pause it, so the intro sometimes never played. */
          if (unlockSeq !== clipSeq) return;
          try { hankAudioEl.pause(); hankAudioEl.currentTime = 0; } catch (e) {}
        }).catch(function () {});
      } else {
        hankAudioUnlocked = true;
      }
    } catch (e) {}
  }
  function stopHankAudio() {
    clipSeq++;
    usingHankAudio = false;
    headLinePlaying = false;
    greetingHoldUntil = 0;
    if (speakNextTimer) { clearTimeout(speakNextTimer); speakNextTimer = null; }
    if (speakWatch) { clearTimeout(speakWatch); speakWatch = null; }
    if (!hankAudioEl) return;
    try { hankAudioEl.onended = null; hankAudioEl.onerror = null; hankAudioEl.pause(); } catch (e) {}
    try { hankAudioEl.removeAttribute("src"); hankAudioEl.load(); } catch (e) {}
  }
  function preloadHankAudio(texts) {
    var keys = texts || Object.keys(HANK_AUDIO || {});
    keys.forEach(function (text) {
      var file = HANK_AUDIO[text];
      if (!file) return;
      try {
        var a = new Audio();
        a.preload = "auto";
        a.src = audioUrl(file);
      } catch (e) {}
    });
  }

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }

  function hideListenBar() {
    var bar = document.getElementById("listen-bar");
    if (bar) {
      bar.hidden = true;
      bar.setAttribute("data-hank-bot-folded", "1");
    }
  }

  function build() {
    GROK_IN_POPUP = !(document.body && document.body.getAttribute("data-hankbot-grok") === "off");
    root = document.createElement("div");
    root.id = "hank-bot";
    /* v16: start folded to the small round launcher on every screen size; Hankbot talks only after it's opened */
    root.className = "needs-gesture";
    root.setAttribute("data-state", "idle");
    root.innerHTML =
      '<div class="hank-bot-launcher-wrap">' +
      '<span class="hank-bot-launcher-label">HankBot helper</span>' +
      '<button type="button" class="hank-bot-launcher" id="hank-bot-launcher"><span class="hank-bot-avatar hank-bot-avatar--sm">' + ANIM_FACE + '</span> Chat with Hankbot</button>' +
      '</div>' +
      '<section class="hank-bot-panel" role="dialog" aria-labelledby="hank-bot-title" aria-describedby="hank-bot-greeting">' +
        '<div class="hank-bot-head">' +
          '<div class="hank-bot-avatar hank-bot-avatar--lg" aria-hidden="true">' + ANIM_FACE + '</div>' +
          '<div class="hank-bot-head-title"><p class="hank-bot-kicker">A little helper</p><h2 id="hank-bot-title">Hankbot<span aria-hidden="true">™</span></h2></div>' +
          '<div class="hank-bot-head-actions">' +
            '<button type="button" id="hank-bot-mute" aria-pressed="false">Mute</button>' +
            '<button type="button" id="hank-bot-stop">Stop</button>' +
            '<button type="button" id="hank-bot-hide" aria-label="Hide the chat">Hide</button>' +
          '</div>' +
        '</div>' +
        '<p class="hank-bot-hint" id="hank-bot-hint">Tap anywhere to hear Hank</p>' +
        '<p class="hank-bot-status is-greeting" id="hank-bot-greeting-status">HankBot is saying hello. Tap Stop anytime.</p>' +
        '<p class="hank-bot-status is-reading" id="hank-bot-reading">Hank is reading this page. Tap Stop anytime.</p>' +
        '<p class="hank-bot-status is-listening" id="hank-bot-listening">The microphone is on. I\'m listening.</p>' +
        '<div class="hank-bot-welcome" id="hank-bot-welcome">' +
          '<div class="hank-bot-msg hank" id="hank-bot-greeting-msg">' +
            '<div class="hank-bot-bubble" id="hank-bot-greeting"><p>' + escapeHtml(greetingText()) + '</p></div>' +
          '</div>' +
        '</div>' +
        '<div class="hank-bot-log" id="hank-bot-log"></div>' +
        '<div class="hank-bot-actions">' +
          '<button type="button" class="hank-bot-btn mic btn-span" id="hank-bot-mic-cta" aria-label="Turn on my microphone" aria-pressed="false">Turn on my microphone</button>' +
          '<button type="button" class="hank-bot-btn alt btn-span" id="hank-bot-ask">I have a question</button>' +
          '<p class="hank-bot-no-mic" id="hank-bot-no-mic" hidden>' + TYPE_HINT + '</p>' +
          (GROK_IN_POPUP ? '<div class="hank-bot-grok-cta" id="hank-bot-grok-cta"><a class="get-grok-btn" href="' + REFERRAL + '" target="_blank" rel="noopener" aria-label="Get Grok Bot two weeks for free">Get Grok Bot two weeks for free</a></div>' : '') +
        '</div>' +
        '<form class="hank-bot-form" id="hank-bot-form">' +
          '<label class="skip" for="hank-bot-input">Your question</label>' +
          '<input type="text" id="hank-bot-input" name="question" autocomplete="off" maxlength="500" placeholder="Type a question">' +
          '<button type="button" class="hank-bot-btn alt hank-bot-mic-tiny" id="hank-bot-mic-tiny" aria-label="Use the microphone" aria-pressed="false" hidden>Mic</button>' +
          '<button type="submit" class="hank-bot-btn hank-bot-send">Send</button>' +
        '</form>' +
      '</section>';
    document.body.appendChild(root);

    logEl = $("#hank-bot-log", root);
    hintEl = $("#hank-bot-hint", root);
    inputEl = $("#hank-bot-input", root);
    muteBtn = $("#hank-bot-mute", root);
    stopBtn = $("#hank-bot-stop", root);
    micCta = $("#hank-bot-mic-cta", root);
    micTiny = $("#hank-bot-mic-tiny", root);
    noMicNote = $("#hank-bot-no-mic", root);

    if (!hasMicApi || hideMicForBrowser()) {
      hideMicButtons();
    } else {
      document.body.classList.add("hank-bot-has-mic");
    }

    $("#hank-bot-hide", root).addEventListener("click", hidePanel);
    $("#hank-bot-launcher", root).addEventListener("click", function () {
      openPanel();
    });
    muteBtn.addEventListener("click", toggleMute);
    stopBtn.addEventListener("click", function () { stopSpeech(true); });
    $("#hank-bot-ask", root).addEventListener("click", function () {
      openPanel();
      root.classList.add("ask-open");
      inputEl.focus();
    });
    if (hasMicApi && !hideMicForBrowser()) {
      micCta.addEventListener("click", toggleMic);
      micTiny.addEventListener("click", toggleMic);
    }
    $("#hank-bot-form", root).addEventListener("submit", function (e) {
      e.preventDefault();
      submitQuestion(inputEl.value);
    });

    applyMute(localStorage.getItem(MUTE_KEY) === "1");
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function linkify(s) {
    var esc = escapeHtml(s);
    esc = esc.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+|\/?[\w.-]+\.html(?:#[\w.-]+)?)\)/g, function (_, label, href) {
      var safe = href.replace(/"/g, "");
      return '<a href="' + safe + '">' + label + "</a>";
    });
    return esc.replace(/(^|[^"'>=])([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi, function (_, pre, email) {
      return pre + '<a href="mailto:' + email + '">' + email + "</a>";
    });
  }

  function clearGestureHint() {
    gestureUnlocked = true;
    root.classList.remove("needs-gesture");
  }

  function hidePageFace() {
    if (pageFaceTimer) { clearTimeout(pageFaceTimer); pageFaceTimer = null; }
    if (document.body) document.body.classList.add(PAGE_FACE_HIDE);
  }
  function showPageFace() {
    if (pageFaceTimer) { clearTimeout(pageFaceTimer); pageFaceTimer = null; }
    if (document.body) document.body.classList.remove(PAGE_FACE_HIDE);
  }
  /* Fade the on-page face (e.g. .hankbot-corner) so only the pop-up face remains.
     If the pop-up is not open, fade it back in after the transition. */
  function hidePageFaceForGrokClick() {
    hidePageFace();
    if (root && root.classList.contains("is-open")) return;
    pageFaceTimer = setTimeout(function () {
      pageFaceTimer = null;
      if (!root || !root.classList.contains("is-open")) showPageFace();
    }, PAGE_FACE_FADE_MS);
  }
  function isGrokLaunch(el) {
    if (!el || !el.closest) return false;
    return !!(el.closest(".get-grok-btn") || el.closest('a[href*="grok.com/refer"]'));
  }

  function openPanel() {
    var wasOpen = root.classList.contains("is-open");
    root.classList.add("is-open");
    hidePageFace();
    unlockHankAudio();
    /* Already open (launcher face stays visible, or "I have a question"): do not restart the intro. */
    if (wasOpen) return;
    maybeStartAutoRead();
  }
  function hidePanel() {
    root.classList.remove("is-open");
    showPageFace();
    stopSpeech(true);
    stopListening();
  }

  function addMessage(who, html, id) {
    var wrap = document.createElement("div");
    wrap.className = "hank-bot-msg " + who;
    if (id) wrap.id = id;
    wrap.innerHTML = '<div class="hank-bot-bubble">' + html + "</div>";
    logEl.appendChild(wrap);
    if (root) root.classList.add("has-log");
    logEl.scrollTop = logEl.scrollHeight;
    return wrap;
  }

  function applyMute(on) {
    muted = !!on;
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch (e) {}
    muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
    muteBtn.textContent = muted ? "Unmute" : "Mute";
    muteBtn.classList.toggle("is-on", muted);
    if (muted) stopSpeech(false);
  }
  function toggleMute() { applyMute(!muted); }

  function pickVoice() {
    if (!window.speechSynthesis) return null;
    var voices = window.speechSynthesis.getVoices() || [];
    var en = voices.filter(function (v) { return /^en(-|_|$)/i.test(v.lang || "") || /english/i.test(v.name || ""); });
    var pool = en.length ? en : voices;
    function score(v) {
      var n = (v.name || "");
      if (/kokoro/i.test(n)) return -100;
      var s = 0;
      if (/natural|neural|online/i.test(n)) s += 8;
      if (/google/i.test(n)) s += 6;
      if (/premium|enhanced|samantha|aria|jenny|guy|davis|andrew|emma|susan/i.test(n)) s += 3;
      if (/en-US/i.test(v.lang || "")) s += 2;
      if (v.localService === false) s += 1;
      return s;
    }
    pool = pool.slice().sort(function (a, b) { return score(b) - score(a); });
    return pool[0] || null;
  }

  function speakPlain(text) {
    return String(text || "")
      .replace(/\u2122/g, "")
      .replace(/\(TM\)/gi, "")
      .replace(/\bHankbot\s+TM\b/gi, "Hankbot")
      .replace(/\$1\.99/g, "a dollar ninety-nine")
      .replace(/\$(\d+)\.(\d{2})/g, function (_, d, c) {
        var n = ["zero","one","two","three","four","five","six","seven","eight","nine"][Number(c)];
        return (d === "1" ? "a dollar " : d + " dollars ") + (n || c);
      })
      .replace(/Grok Bot/g, "Grok Bot")
      .replace(/\s+/g, " ")
      .trim();
  }

  function chunkText(text) {
    var parts = [];
    var paras = String(text).split(/\n+/);
    paras.forEach(function (p) {
      p = p.trim();
      if (!p) return;
      if (p.length < 280) { parts.push(p); return; }
      var bits = p.replace(/([.!?])\s+/g, "$1\u0001").split("\u0001"); /* no regex lookbehind: older Safari/iOS < 16.4 cannot parse it */
      var buf = "";
      bits.forEach(function (b) {
        if ((buf + " " + b).length > 280 && buf) { parts.push(buf); buf = b; }
        else buf = buf ? buf + " " + b : b;
      });
      if (buf) parts.push(buf);
    });
    return parts;
  }

  function collectPitch() {
    var blocks = [];
    var nodes = document.querySelectorAll("main [data-speak]");
    if (nodes.length) {
      nodes.forEach(function (el) {
        if (el.closest("#hank-bot, .listen-bar, .pay-overlay, .site-nav, header, footer")) return;
        var custom = el.getAttribute("data-speak-text");
        var text = custom || el.innerText || "";
        text = text.replace(/\s+/g, " ").trim();
        if (text) blocks.push(text);
      });
    }
    if (!blocks.length) {
      document.querySelectorAll("main h1, main .lead, main .price-tag, main .prose p, main .prose li, main .result-box p, main .teaser-box p").forEach(function (el) {
        if (el.closest("#hank-bot, .listen-bar, .pay-overlay, .btn-row, .pending-note")) return;
        var t = (el.innerText || "").replace(/\s+/g, " ").trim();
        if (t && t.length > 1) blocks.push(t);
      });
    }
    return blocks.map(speakPlain).filter(Boolean);
  }

  function endReader() {
    if (!readerActive) return;
    readerActive = false;
    var input = document.getElementById("hankbot-reader-toggle");
    if (input) input.checked = false;
  }
  function stopSpeech(pauseMic) {
    endReader();
    queue = [];
    speaking = false;
    currentSpeakText = "";
    greetingLeft = 0;
    stopHankAudio();
    if (root) {
      root.setAttribute("data-state", wantListen ? "listening" : "idle");
      root.removeAttribute("data-phase");
    }
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }

  function speakQueue(parts, opts) {
    opts = opts || {};
    if (muted || !parts.length) return;
    if (!opts.append) {
      endReader();
      stopHankAudio();
      try { window.speechSynthesis.cancel(); } catch (e) {}
      queue = parts.slice();
    } else {
      queue = queue.concat(parts);
    }
    if (speaking && !opts.forceStart) return;
    speakNext();
  }

  function markSpeechStarted() {
    autoReadStarted = true;
  }

  function setSpeakPhase(phase) {
    if (!root) return;
    if (phase) root.setAttribute("data-phase", phase);
    else root.removeAttribute("data-phase");
  }
  /* After a spoken chunk: 280ms by default. After the last greeting clip,
     wait GREETING_PAUSE_MS (1.1s) from when that audio has actually stopped
     before the page intro. iOS/WebKit often fires "ended" twice, or slightly
     before the audible tail finishes; a second callback used to schedule the
     intro on the default 280ms gap (same as clip-to-clip), which sounded like
     no pause. There is no separate mobile chain — this scheduler is the
     phone path too. */
  function scheduleSpeakNext(gap, advanceGreeting, mySeq) {
    if (mySeq != null) {
      if (mySeq !== clipSeq) return;
      if (clipAdvanceSeq === mySeq) return;
      clipAdvanceSeq = mySeq;
    }
    if (speakWatch) { clearTimeout(speakWatch); speakWatch = null; }
    if (advanceGreeting && greetingLeft > 0) {
      greetingLeft -= 1;
      if (greetingLeft === 0) {
        gap = GREETING_PAUSE_MS;
        greetingHoldUntil = Date.now() + gap;
        logSpeak("greeting-pause", "", String(gap));
      }
    }
    if (speakNextTimer) { clearTimeout(speakNextTimer); speakNextTimer = null; }
    speakNextTimer = setTimeout(function () {
      speakNextTimer = null;
      if (greetingLeft === 0) setSpeakPhase(queue.length ? "pitch" : null);
      speakNext();
    }, Math.max(0, gap));
  }

  /* Wait until currentTime has stopped advancing, so a premature iOS "ended"
     does not start the greeting pause (or the next clip) during the audible tail. */
  function whenClipReallyEnded(el, mySeq, done) {
    var lastT = -1;
    var idleTicks = 0;
    function sample() {
      if (mySeq !== clipSeq) return;
      var t = 0, dur = 0;
      try { t = el.currentTime || 0; dur = el.duration || 0; } catch (e) {}
      if (isFinite(dur) && dur > 1 && t < dur - 0.35) {
        lastT = t;
        idleTicks = 0;
        setTimeout(sample, Math.min(400, Math.max(50, (dur - t) * 1000)));
        return;
      }
      if (t > lastT + 0.015) {
        lastT = t;
        idleTicks = 0;
        setTimeout(sample, 50);
        return;
      }
      idleTicks += 1;
      if (idleTicks < 2) { setTimeout(sample, 50); return; }
      logSpeak("mp3-ended", currentSpeakText || "", "");
      done();
    }
    sample();
  }

  function armClipWatchdog(el, mySeq, text, url) {
    if (speakWatch) { clearTimeout(speakWatch); speakWatch = null; }
    var dur = 0;
    try { dur = el.duration; } catch (e) { dur = 0; }
    var wait = (isFinite(dur) && dur > 0 ? dur * 1000 : 20000) + 2500;
    speakWatch = setTimeout(function () {
      speakWatch = null;
      if (mySeq !== clipSeq || !usingHankAudio) return;
      try {
        if (el && !el.paused && !el.ended) {
          armClipWatchdog(el, mySeq, text, url);
          return;
        }
      } catch (e) {}
      logSpeak("mp3-timeout", text, url);
      whenClipReallyEnded(el, mySeq, function () {
        scheduleSpeakNext(80, true, mySeq);
      });
    }, wait);
  }

  function playHankClip(text, file) {
    usingHankAudio = true;
    ensureHankAudio();
    var url = audioUrl(file);
    var mySeq = ++clipSeq;
    currentSpeakText = text;
    hankAudioEl.onended = function () {
      if (mySeq !== clipSeq) return;
      markSpeechStarted();
      whenClipReallyEnded(hankAudioEl, mySeq, function () {
        scheduleSpeakNext(280, true, mySeq);
      });
    };
    hankAudioEl.onerror = function () {
      if (mySeq !== clipSeq) return;
      logSpeak("mp3-error", text, url);
      usingHankAudio = false;
      if (readerActive) { scheduleSpeakNext(80, true, mySeq); return; }
      speakWithSynthesis(text);
    };
    try { hankAudioEl.src = url; } catch (e) {
      logSpeak("mp3-error", text, url);
      usingHankAudio = false;
      speakWithSynthesis(text);
      return;
    }
    logSpeak("mp3", text, url);
    if (speakWatch) { clearTimeout(speakWatch); speakWatch = null; }
    function onMeta() {
      try { hankAudioEl.removeEventListener("loadedmetadata", onMeta); } catch (e) {}
      if (mySeq !== clipSeq) return;
      armClipWatchdog(hankAudioEl, mySeq, text, url);
    }
    try { hankAudioEl.addEventListener("loadedmetadata", onMeta); } catch (e) {}
    var p = hankAudioEl.play();
    if (p && p.then) {
      p.then(function () {
        if (mySeq !== clipSeq) return;
        markSpeechStarted();
        hankAudioUnlocked = true;
        armClipWatchdog(hankAudioEl, mySeq, text, url);
      }).catch(function () {
        /* superseded by a newer clip or a stop: not a real block */
        if (mySeq !== clipSeq) return;
        logSpeak("mp3-blocked", text, url);
        usingHankAudio = false;
        if (readerActive) { scheduleSpeakNext(80, true, mySeq); return; }
        speakWithSynthesis(text);
      });
    }
  }

  function speakWithSynthesis(next) {
    if (!window.speechSynthesis) {
      logSpeak("none", next, "");
      scheduleSpeakNext(80, true);
      return;
    }
    currentSpeakText = next;
    var u = new SpeechSynthesisUtterance(next);
    var voice = pickVoice();
    if (voice) u.voice = voice;
    u.rate = 0.92;
    u.pitch = 1;
    u.lang = (voice && voice.lang) || "en-US";
    u.onstart = function () {
      if (speakWatch) { clearTimeout(speakWatch); speakWatch = null; }
      markSpeechStarted();
      logSpeak("speechSynthesis", next, "");
    };
    u.onend = function () {
      if (speakWatch) { clearTimeout(speakWatch); speakWatch = null; }
      scheduleSpeakNext(280, true);
    };
    u.onerror = function () {
      if (speakWatch) { clearTimeout(speakWatch); speakWatch = null; }
      logSpeak("speechSynthesis-error", next, "");
      scheduleSpeakNext(80, true);
    };
    try { window.speechSynthesis.speak(u); } catch (e) {
      root.classList.add("needs-gesture");
      speaking = false;
      logSpeak("speechSynthesis-throw", next, "");
      scheduleSpeakNext(80, true);
      return;
    }
    /* Real Chrome with no usable voices (common in headless Linux, and it can hang some desktops)
       accepts speak() but never fires onstart/onend, which used to leave data-state="speaking"
       and block the microphone. Move on if nothing starts. */
    speakWatch = setTimeout(function () {
      speakWatch = null;
      try { window.speechSynthesis.cancel(); } catch (e) {}
      logSpeak("speechSynthesis-timeout", next, "");
      scheduleSpeakNext(80, true);
    }, 1500);
  }

  function speakNext() {
    if (muted && !readerActive) { queue = []; speaking = false; greetingLeft = 0; greetingHoldUntil = 0; setSpeakPhase(null); stopHankAudio(); return; }
    if (greetingHoldUntil && Date.now() < greetingHoldUntil) {
      var hold = greetingHoldUntil - Date.now();
      if (speakNextTimer) { clearTimeout(speakNextTimer); speakNextTimer = null; }
      speakNextTimer = setTimeout(function () { speakNextTimer = null; speakNext(); }, hold);
      return;
    }
    greetingHoldUntil = 0;
    if (speakWatch) { clearTimeout(speakWatch); speakWatch = null; }
    var next = queue.shift();
    if (!next) {
      endReader();
      speaking = false;
      usingHankAudio = false;
      greetingLeft = 0;
      root.setAttribute("data-state", wantListen ? "listening" : "idle");
      setSpeakPhase(null);
      return;
    }
    pauseListen();
    speaking = true;
    root.setAttribute("data-state", "speaking");
    if (greetingLeft > 0) setSpeakPhase("greeting");
    else setSpeakPhase("pitch");
    var file = clipForText(next);
    if (file) {
      playHankClip(next, file);
      return;
    }
    if (readerActive) {
      if (next === READER_GROK_PITCH) {
        /* No pre-recorded clip for the offer line; use the browser voice once. */
        logSpeak("reader-browser-voice", next, "");
        speakWithSynthesis(next);
        return;
      }
      /* no voice-B recording for this text: skip it rather than use a different voice */
      logSpeak("reader-no-clip", next, "");
      scheduleSpeakNext(0, true);
      return;
    }
    speakWithSynthesis(next);
  }

  function maybeStartAutoRead() {
    if (muted) {
      root.classList.remove("needs-gesture");
      return;
    }
    /* Opening the launcher (or the on-page face) is the gesture. Do not mark
       greeted until speech actually starts, so a blocked/failed speak can be retried. */
    gestureUnlocked = true;
    root.classList.remove("needs-gesture");
    unlockHankAudio();
    /* Greeting must play on every page load, including refresh. sessionStorage
       used to remember "already greeted" for the whole tab, so refresh skipped it. */
    try { sessionStorage.removeItem(GREETED_KEY); } catch (e) {}
    /* v26: every open of the helper starts the intro again. The old
       "if (autoReadStarted) return" skipped it on the 2nd+ open. */
    speakGreetingThenPitch();
  }

  /* v16: on pages other than the scrubber, open with that page's own line and read only the first few blocks */
  function pagePitch() {
    var pitch = collectPitch();
    if (IS_SCRUBBER) return pitch;
    var out = [], total = 0;
    for (var i = 0; i < pitch.length && out.length < 4 && total < 700; i++) { out.push(pitch[i]); total += pitch[i].length; }
    return (PAGE.intro ? chunkText(PAGE.intro) : []).concat(out);
  }
  function speakGreetingThenPitch() {
    var intro = chunkText(greetingText());
    var pitch = pagePitch();
    greetingLeft = intro.length;
    greetingHoldUntil = 0;
    /* Phone and desktop share this queue. The 1.1s post-greeting pause is
       applied in scheduleSpeakNext when greetingLeft hits 0, after the last
       greeting clip has actually stopped; speakNext will not start the page
       intro while greetingHoldUntil is in the future. */
    /* forceStart: a stale "speaking" flag (e.g. from the reader line) must not swallow the intro */
    speakQueue(intro.concat(pitch), { forceStart: true });
  }

  function readPitch(opts) {
    opts = opts || {};
    clearGestureHint();
    if (!opts.append) stopSpeech(true);
    var pitch = pagePitch();
    if (!pitch.length) pitch = IS_SCRUBBER ? ["This page is a helper called Spam-Call Scrubber. It costs a dollar ninety-nine, one time."] : ["This is Hank Whitfield's site: plain-English guides to computers and AI."];
    speakQueue(pitch, { append: !!opts.append });
  }

  function onFirstGesture() {
    unlockHankAudio();
    if (gestureUnlocked) return;
    /* pointerdown on the launcher fires before click adds .is-open. Opening
       the panel (launcher, corner face, or "I have a question") starts the
       greeting from openPanel(); do not start it here while folded. */
    if (root && !root.classList.contains("is-open")) return;
    gestureUnlocked = true;
    maybeStartAutoRead();
  }

  /* ---- Mic ---- */
  function setMicUi(live) {
    if (!micCta) return;
    if (hideMicForBrowser()) { hideMicButtons(); return; }
    micCta.classList.toggle("is-live", live);
    micCta.textContent = live ? "Microphone is on — tap to stop" : "Turn on my microphone";
    micCta.setAttribute("aria-pressed", live ? "true" : "false");
    micCta.setAttribute("aria-label", live ? "Microphone is on, tap to stop" : "Turn on my microphone");
    if (micTiny) {
      micTiny.hidden = !hasMicApi;
      micTiny.classList.toggle("is-live", live);
      micTiny.textContent = live ? "Mic on" : "Mic";
      micTiny.setAttribute("aria-pressed", live ? "true" : "false");
      micTiny.setAttribute("aria-label", live ? "Microphone is on, tap to stop" : "Use the microphone");
    }
  }

  function releaseMicStream() {
    if (!micStream) return;
    try { micStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    micStream = null;
  }

  function setMicStarting() {
    if (!micCta) return;
    micCta.classList.remove("is-live");
    micCta.textContent = "Starting the microphone\u2026";
    micCta.setAttribute("aria-pressed", "false");
    micCta.setAttribute("aria-label", "Starting the microphone");
  }

  function stopListening() {
    wantListen = false;
    recogRunning = false;
    clearTimeout(micStartTimer); micStartTimer = null;
    clearTimeout(restartTimer);
    restartTimer = null;
    if (recognition) {
      try { recognition.abort(); } catch (e) {}
      try { recognition.stop(); } catch (e) {}
    }
    releaseMicStream();
    setMicUi(false);
    if (root && !speaking) root.setAttribute("data-state", "idle");
  }

  function toggleMic() {
    if (hideMicForBrowser()) { hideMicButtons(); focusQuestionBox(); return; }
    /* v27: only "tap to stop" when recognition is really running. If an earlier
       tap set wantListen but recognition never started, this tap tries again. */
    if (wantListen && recogRunning) stopListening();
    else enableMic(true);
  }

  function micFailText(reason) {
    var r = String(reason || "");
    var typeOrChrome = "Please type your question, or use Chrome for voice.";
    if (/^(not-allowed|NotAllowedError|PermissionDeniedError|SecurityError)$/.test(r))
      return "Your browser blocked the microphone for this site. Click the little icon at the left of the web address, set Microphone to Allow, then tap Turn on my microphone again.";
    if (r === "service-not-allowed" || r === "network") {
      if (looksLikeBrave())
        return "Brave blocks voice typing. " + typeOrChrome;
      if (r === "network")
        return "This browser couldn't reach its speech service, so I can't hear you right now. " + typeOrChrome;
      return "This browser won't let me use its speech service here. " + typeOrChrome;
    }
    if (r === "language-not-supported")
      return "This browser's speech service can't transcribe here right now. " + typeOrChrome;
    if (/^(audio-capture|NotFoundError|NotReadableError|OverconstrainedError|DevicesNotFoundError)$/.test(r))
      return "I couldn't find a working microphone. Check that one is plugged in and not being used by another app.";
    if (r === "no-start")
      return "The microphone didn't start. Tap Turn on my microphone to try again, or type your question below.";
    return "I couldn't use the microphone. If a permission box appeared, choose Allow. You can also type your question below.";
  }
  function focusQuestionBox() {
    if (!inputEl) return;
    try { inputEl.focus(); } catch (e) {}
  }
  function micFail(reason) {
    wantListen = false;
    recogRunning = false;
    clearTimeout(micStartTimer); micStartTimer = null;
    if (recognition) { try { recognition.abort(); } catch (e) {} }
    releaseMicStream();
    setMicUi(false);
    if (root && !speaking) root.setAttribute("data-state", "idle");
    logSpeak("mic-error", reason || "", "");
    addMessage("hank", "<p>" + escapeHtml(micFailText(reason)) + "</p>");
    focusQuestionBox();
  }

  function beginListening(fromButton) {
    wantListen = true;
    /* v27: cancel anything that began speaking while the permission box was up,
       then start recognition even if a late "speaking" flag was left behind.
       The button says "Microphone is on" only after recognition.onstart. */
    stopSpeech(true);
    setMicStarting();
    micRetried = false;
    clearTimeout(micStartTimer);
    micStartTimer = setTimeout(function () {
      micStartTimer = null;
      if (wantListen && !recogRunning) micFail("no-start");
    }, 6000);
    startRecognition(true);
    if (fromButton) {
      addMessage("hank", "<p>I'll listen when you talk. If a permission box appears, choose Allow. You can also type below anytime.</p>");
    }
  }

  function enableMic(fromButton) {
    if (!hasMicApi || hideMicForBrowser()) {
      if (hideMicForBrowser()) { hideMicButtons(); focusQuestionBox(); }
      return;
    }
    if (wantListen && recogRunning) return;
    clearGestureHint();
    /* v36: start recognition in this same tap. Recognition shows the permission
       prompt itself. A getUserMedia-then-timeout start breaks Safari, which
       needs start() in the click/tap handler. */
    beginListening(fromButton);
  }

  function pauseListen() {
    if (!recognition) return;
    try { recognition.stop(); } catch (e) {}
  }
  function resumeListenSoon() {
    if (!wantListen) return;
    clearTimeout(restartTimer);
    restartTimer = setTimeout(startRecognition, 350);
  }

  function startRecognition(force) {
    if (!hasMicApi || !wantListen || hideMicForBrowser()) return;
    if (!force && speaking) return; /* v30: muted only silences Hank's voice; it must not stop the mic */
    if (force) { speaking = false; queue = []; }
    if (!recognition) {
      recognition = new SpeechRec();
      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      try { recognition.continuous = false; } catch (e) {}
      recognition.onresult = function (ev) {
        var t = "";
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) t += ev.results[i][0].transcript;
        }
        t = t.trim();
        if (t) {
          /* One listening session per tap: stop and reset the button, then ask. */
          wantListen = false;
          recogRunning = false;
          clearTimeout(micStartTimer); micStartTimer = null;
          try { recognition.stop(); } catch (e) {}
          setMicUi(false);
          if (root && !speaking) root.setAttribute("data-state", "idle");
          submitQuestion(t);
        }
      };
      recognition.onstart = function () {
        recogRunning = true;
        clearTimeout(micStartTimer); micStartTimer = null;
        logSpeak("mic-start", "", "");
        if (!wantListen) return;
        setMicUi(true);
        if (root && !speaking) root.setAttribute("data-state", "listening");
      };
      recognition.onerror = function (ev) {
        var err = ev && ev.error;
        logSpeak("mic-onerror", err || "", "");
        if (err === "no-speech" || err === "aborted") return;
        if (err === "not-allowed" || err === "service-not-allowed" || err === "audio-capture" || err === "network" || err === "language-not-supported") {
          micFail(err);
        } else {
          logSpeak("mic-error", err || "", "");
        }
      };
      recognition.onend = function () {
        recogRunning = false;
        wantListen = false;
        clearTimeout(micStartTimer); micStartTimer = null;
        setMicUi(false);
        if (root && !speaking) root.setAttribute("data-state", "idle");
      };
    }
    try {
      recognition.start();
    } catch (e) {
      var msg = (e && (e.name || e.message)) || "start-failed";
      if (msg === "InvalidStateError" && recogRunning) return;
      if (msg === "InvalidStateError") {
        /* already stopping or starting: try once more in this same tap, then give up */
        try { recognition.abort(); } catch (e2) {}
        try { recognition.start(); } catch (e3) { micFail(String((e3 && (e3.name || e3.message)) || msg)); }
      } else micFail(String(msg));
    }
  }

  /* ---- Questions / nav ---- */
  var LOCAL = [
    { re: /\b(buy|pay|checkout|purchase|payment|how do i (buy|pay)|order)\b/i, nav: "pay",
      reply: "The price is a dollar ninety-nine, one time. I'll open the payment choices for you. Pick the way that feels simplest." },
    { re: /\b(books?|guides?|newbies)\b/i, href: "books.html", label: "the Books page",
      reply: "You can find my books on [the Books page](books.html)." },
    { re: /\b(home|start|front page|main page)\b/i, href: "index.html", label: "the home page",
      reply: "Sure — here's [the home page](index.html)." },
    { re: /\b(contact|email|say hello|write to you)\b/i, href: "contact.html", label: "the Contact page",
      reply: "You can reach me on [the Contact page](contact.html). I read every note." },
    { re: /\b(about hank|who is hank)\b/i, href: "about.html", label: "the About Hank page",
      reply: "There's a short introduction on [the About Hank page](about.html)." },
    { re: /\b(slides?|slideshow|slide show)\b/i, href: "slides.html", label: "the Slide Shows page",
      reply: "The free slide shows live on [the Slide Shows page](slides.html)." },
    { re: /\b(whatsapp|what's app|whats app)\b/i, href: "whatsapp-guide.html", label: "the WhatsApp guide",
      reply: "I have a free beginner guide here: [WhatsApp for Beginners](whatsapp-guide.html)." },
    { re: /\b(privacy|legal|affiliate|terms)\b/i, href: "legal.html", label: "the legal page",
      reply: "The privacy policy and affiliate notes are on [the legal page](legal.html)." }
  ];

  function openPay() {
    var buy = document.getElementById("buy");
    location.hash = "pay";
    if (buy) { /* overlay opens via hash */ }
  }

  function localIntent(text) {
    for (var i = 0; i < LOCAL.length; i++) {
      if (LOCAL[i].nav === "pay" && !IS_SCRUBBER) continue; /* v16: payment choices only exist on the scrubber page */
      if (LOCAL[i].re.test(text)) return LOCAL[i];
    }
    return null;
  }

  /* ---- v16: page-aware answers. The Spam-Call Scrubber page keeps its original answers (mockAnswer below).
     Every other page gets its own opening line and backup answers, in Hank's voice. ---- */
  var PAGE_KEY = (function () {
    var f = (location.pathname || "").split("/").pop().toLowerCase();
    if (/^page not found/i.test(document.title || "") || f === "404.html") return "404";
    if (f === "" || f === "index.html") return "home";
    var map = { "about.html": "about", "books.html": "books", "cart.html": "cart", "contact.html": "contact",
      "legal.html": "legal", "slides.html": "slides", "whatsapp-guide.html": "whatsapp",
      "spam-call-scrubber-thanks.html": "thanks", "spam-call-scrubber.html": "scrubber" };
    return map[f] || "other";
  })();
  var IS_SCRUBBER = PAGE_KEY === "scrubber";
  /* 404 can be shown at any address, so its links and endpoints are root-relative */
  var URL_BASE = PAGE_KEY === "404" ? "/" : "";
  function U(page) { return URL_BASE + page; }

  var NOT_ON_SALE = "The books aren't for sale yet. All four are finished in draft and heading toward publication, and buy links will show up on [the Books page](" + U("books.html") + ") when each one is ready. The one thing you can buy today is the Spam-Call Scrubber for a dollar ninety-nine, one time.";
  var MORE_NUMBERS = "Yes. It works for more than one phone number. You can use it for your phone, your mom and dad's phones, your brother's, your sister's. I put in everybody's number I could think of, so their spam calls would drop too. Just get their OK first.";

  var PAGES = {
    home: {
      intro: "I'm a grandfather from farm country in the Midwest, in a little town where the grain elevator is still the tallest thing around. These days I have more time to spend with my grandkids. My dad, Merle, is a senior, and these guides started with him.",
      answers: [
        [/\b(what is this|what('?s| is) this (site|page)|what do you do|what('?s| is) here)\b/i, "This is my home on the web. I write short, friendly guides to computers and AI for beginners and seniors. You'll find my books, free slide shows, a free WhatsApp guide, and a little $1.99 helper called the Spam-Call Scrubber. If you're not sure where to go, start with [the Books page](books.html)."],
        [/\b(where (do|should) i (start|begin)|new to (computers|this|ai)|beginner|start here)\b/i, "If computers feel new, start with Computers Made Easy for Seniors. If you'd like to try AI, start with 10 Things You Can Do with Grok Bot. Both are on [the Books page](books.html). No question is too basic."],
        [/\b(buy|price|cost|how much|purchase|order|for sale|available)\b/i, NOT_ON_SALE],
        [/\b(free)\b/i, "The slide shows and the WhatsApp guide are free. Look on [the Slide Shows page](slides.html) and [WhatsApp for Beginners](whatsapp-guide.html)."]
      ]
    },
    about: {
      intro: "This page is about me, and how these guides got started at the kitchen table with my dad, Merle. He's a senior, and he's been learning computers for years.",
      answers: [
        [/\b(merle|your dad|your father)\b/i, "Merle is my dad. He's a senior. He can fix a fence, read the sky, and get a stubborn gate to close. He's been learning computers for years now. He forgets a little, laughs about it, and comes right back for more. The books are dedicated to him."],
        [/\b(how did (it|this|you) (start|begin|get started)|why do you write|why (did|do) you (start|write)|how it started)\b/i, "It started at the kitchen table. Dad wanted to open a photo someone had emailed him, and he was afraid one wrong click would break the machine. I told him a computer is not a tractor. It won't throw a rod if you poke the wrong thing. When that picture opened, he grinned, and I knew a patient guide would help."],
        [/\b(who are you|who is hank|about (you|hank)|where are you from|where do you live|tell me about yourself)\b/i, "I'm a grandfather from farm country in the Midwest, in a little town where the grain elevator is still the tallest thing around. I write simple, friendly guides for people who don't speak tech."],
        [/\b(paid|sponsor(ed)?|independent|work for|endorsed)\b/i, "I'm independent. I'm not paid by the companies I write about, and I'll tell you what a tool can't do, not just what it can."],
        [/\b(buy|price|cost|how much|purchase|for sale|available)\b/i, NOT_ON_SALE]
      ]
    },
    books: {
      intro: "This is my bookshelf. There are four books: two Grok Bot for Newbies books, Computers Made Easy for Seniors, and Grok Bot for Musicians. They're finished in draft and coming soon to this site.",
      answers: [
        [/\b(buy|price|cost|how much|purchase|order|for sale|available|when (will|can|are)|release|come out)\b/i, "The books aren't for sale yet. All four are finished in draft and heading toward publication. Buy links will show up right here on this page when each one is ready, and no prices are set yet. The one thing you can buy today is the Spam-Call Scrubber for a dollar ninety-nine, one time."],
        [/\b(which (book|one)|where (do|should) i start|beginner|first book|recommend)\b/i, "If AI is new to you, start with Book 1, 10 Things You Can Do with Grok Bot. It's ten easy wins for your first day. If computers themselves feel hard, Computers Made Easy for Seniors goes slow on purpose and covers Windows, Mac, iPad, and Android."],
        [/\b(senior|seniors|computers made easy|older|grandparent)\b/i, "Computers Made Easy for Seniors is the one I wrote with my dad in mind. It covers turning things on, the mouse and keyboard, Wi-Fi, email, video calls with family, photos, passwords, avoiding scams, and a gentle start with AI helpers. There's a one-page cheat sheet to keep by your computer."],
        [/\b(music|musician|musicians|band|royalt(y|ies)|song)\b/i, "Grok Bot for Musicians is 50 ways to let an AI assistant handle the business side of music: royalties, a simple song catalog, release days, booking emails and bios. You stay in charge of anything that needs your signature, your ID, or your money."],
        [/\b(100|hundred|everyday tasks|toolbox)\b/i, "Grok Bot for Newbies: 100 Everyday Tasks is the bigger toolbox: home and family, shopping, travel, email and calendars, work, documents, and realistic side-hustle ideas. Each task has a short explanation and a prompt you can copy."],
        [/\b(10 things|ten things|book 1|book one|first day)\b/i, "Book 1, 10 Things You Can Do with Grok Bot, is ten easy wins for your very first day: saying hello, keeping your privacy in check, planning a week of easy dinners, finding a top-rated dentist or doctor nearby, and setting a reminder so you remember to call."],
        [/\b(slides?|slide show|slideshow)\b/i, "Each book has a free slide show. You'll find them all on [the Slide Shows page](slides.html)."]
      ]
    },
    cart: {
      intro: "This is your cart. Look over what you're getting, then tap Checkout when you're ready. Payments aren't switched on yet, so nothing will charge you.",
      answers: [
        [/\b(checkout|check out|pay|payment|card|paypal|charged?|charge me|safe|secure)\b/i, "Payments aren't switched on yet, so checkout won't charge you. When it's ready, card payments will go through a secure payment page, and PayPal is being set up too."],
        [/\b(empty|what can i (buy|add)|add|what('?s| is) in)\b/i, "The thing you can add right now is the Spam-Call Scrubber, a dollar ninety-nine, one time. You'll find it on [its page](spam-call-scrubber.html)."],
        [/\b(quantity|how many|more than one|other (phone )?numbers?)\b/i, "You can change the quantity in the cart. But one Spam-Call Scrubber already works for more than one phone number, so most folks only need one."],
        [/\b(books?)\b/i, NOT_ON_SALE],
        [/\b(price|cost|how much|total)\b/i, "The Spam-Call Scrubber is a dollar ninety-nine, one time. Your order total is shown at the bottom of the cart."]
      ]
    },
    contact: {
      intro: "This is where you can write to me. Tell me what you're stuck on, which book helped, or what you'd like me to write about next. I read every message.",
      answers: [
        [/\b(how long|when will you (reply|answer|write)|reply|respond|hear back)\b/i, "It may take me a few days, but I read every message and I do write back."],
        [/\b(phone|call you|number|mail|address)\b/i, "Email is the best way to reach me: hello@hankwhitfield.com. I read every note."],
        [/\b(email|contact|reach|write to you|get in touch)\b/i, "Email me at hello@hankwhitfield.com, or tap Write me an email. I read every message, though it may take me a few days to reply."],
        [/\b(fix my|tech support|my (computer|phone|tablet|device)|help me with my)\b/i, "I can't give tech support for your specific device, or medical, legal, or financial advice. But I'm always glad to hear your questions and your ideas for future books."],
        [/\b(password|account number|private|personal (info|information|details))\b/i, "Please don't send passwords, account numbers, or other private details. I'll never ask for them. I use your email only to reply to you."]
      ]
    },
    legal: {
      intro: "This is the fine print, in plain English: my privacy policy, my affiliate disclosure, and a note that I'm independent.",
      answers: [
        [/\b(delete|remove|correct|see) (my )?(info|information|data)\b/i, "Just email hello@hankwhitfield.com, and I'll show you, fix, or delete what I have about you."],
        [/\b(privacy|data|collect|cookies?|track(ing)?|sell)\b/i, "I only collect what you put in an email to me, so I can reply. The hosting company keeps basic site records to keep things running and safe. I don't set my own cookies, I don't use a tracking tool, and I don't sell, rent, or trade your information."],
        [/\b(affiliate|referral|commission|earn|get paid|credit)\b/i, "The Get Grok Bot links on this site are my referral links. If you start Grok Bot through one, I may get credit as a referrer. It doesn't change your price or what I write. I don't use bookstore affiliate links."],
        [/\b(official|affiliated|endorsed|sponsored|trademark)\b/i, "My Grok Bot books are independent, unofficial guides by a regular user. They aren't affiliated with, sponsored by, or endorsed by the company that makes Grok Bot or the owner of the Grok name."],
        [/\b(child|children|kids?)\b/i, "This site is meant for adults. It isn't aimed at children under 13, and I don't knowingly collect their information."],
        [/\b(advice)\b/i, "Nothing on this site is medical, legal, financial, or tax advice. Apps change often, so details may differ by the time you read them."]
      ]
    },
    slides: {
      intro: "These are free slide shows, one for each book plus the WhatsApp guide. You can look through the slides here, read the short script, and download the PowerPoint file.",
      answers: [
        [/\b(download|powerpoint|power point|open (the|it|them)|libreoffice|file)\b/i, "Tap Download the slides under any show. The files open in Microsoft PowerPoint or in the free LibreOffice. There are no animations or transitions to fuss with."],
        [/\b(free|cost|price|how much)\b/i, "They're free to look through and free to download."],
        [/\b(which|how many|what slide shows|list)\b/i, "There are five: 10 Things You Can Do with Grok Bot, 100 Everyday Tasks, Computers Made Easy for Seniors, Grok Bot for Musicians, and WhatsApp for Beginners."],
        [/\b(script|words|video|what do i say)\b/i, "Under each slide show there's a Read the script button. It has the short words that go with each slide."],
        [/\b(bigger|larger|zoom|can't see|small)\b/i, "Click any slide to see a larger picture."]
      ]
    },
    whatsapp: {
      intro: "This is my free WhatsApp guide for beginners. Short sentences, one step at a time, for Android and iPhone. You can't break your phone by following along.",
      answers: [
        [/\b(download|print|openoffice|open office|file)\b/i, "Tap Download for OpenOffice near the top. It's a free file you can open and print if you like."],
        [/\b(android|iphone|which phone|what phone|kind of phone)\b/i, "The guide covers both. When a step is different on Android and iPhone, I say so clearly. Not sure which you have? There's a section called Which kind of phone do I have?"],
        [/\b(break|mistake|wrong|mess up|scared)\b/i, "You can't break your phone by following these steps. If you tap the wrong thing, look for a back arrow at the top of the screen, or the word Cancel or Back."],
        [/\b(free|cost|price|how much)\b/i, "The guide is free."],
        [/\b(official|meta|facebook|affiliated)\b/i, "It's my own independent guide. It's not affiliated with, sponsored by, or endorsed by WhatsApp or Meta."],
        [/\b(video call|call|photos?|pictures?|group|location|status)\b/i, "The guide has sections on calls and text messages, group chats, status updates, and sending photos, files, and your location. Tap Jump to the contents to go straight there."]
      ]
    },
    thanks: {
      intro: "Thank you for buying the Spam-Call Scrubber. Copy the prompt in the box, paste it into Grok Bot, and fill in your name, phone number, and city.",
      answers: [
        [/\b(more than one|multiple (phone )?numbers?|other (phone )?numbers?|another (phone )?number|other phones?|mom and dad|spouse|parent'?s?)\b/i, MORE_NUMBERS],
        [/\b(copy|paste)\b/i, "Tap Copy the prompt. Then open Grok Bot, press and hold in the message box, and choose Paste. Fill in the parts in square brackets before you send it."],
        [/\b(how (do i|to) (use|start)|what (do i do|now|next)|steps?)\b/i, "Tap Copy the prompt, open Grok Bot, and paste it in. Fill in the parts in square brackets: your full name, phone number, and city and state. Then send it and let Grok Bot do the legwork."],
        [/\b(grok bot|account|sign up|install)\b/i, "You'll need a Grok Bot account to run the prompt. You can get it here: [Get Grok Bot](" + REFERRAL + "). It doesn't change what you paid."],
        [/\b(how long|confirmation|email)\b/i, "Give it about 10 minutes to get started. Some sites send a confirmation email you'll need to click, and Grok Bot will tell you which ones."],
        [/\b(still|work|working|calls?)\b/i, "It cuts down a lot of spam, but no tool can stop every call. Some sites take a little while to remove a listing. You can run the prompt again later to check."],
        [/\b(refund|money back|receipt|problem|charged)\b/i, "If something went wrong with your purchase, email me from [the Contact page](contact.html) and I'll help."]
      ]
    },
    "404": {
      intro: "Looks like this address took a wrong turn down the county road. The page you asked for isn't here, but I can point you home or to the books.",
      answers: [
        [/\b(lost|where|wrong|missing|broken|404|not found|help|find)\b/i, "That page isn't on the site. Try [the home page](/index.html) or [the Books page](/books.html). If you were looking for something special, [say hello](/contact.html) and I'll help you find it."]
      ]
    },
    other: { intro: "", answers: [] }
  };
  var PAGE = PAGES[PAGE_KEY] || PAGES.other;

  /* answers that fit any page except the scrubber page (which keeps its own) */
  var SHARED = [
    [/\b(what( is|'?s)? your name|who are you|what are you called|are you hankbot|(hey|hi|hello) hankbot)\b/i, "I'm Hankbot, a little helper on Hank Whitfield's site. I can answer questions about this page and the rest of the site. Hank himself is a real person; I'm the bot on the page."],
    [/\b(are you a (robot|bot|computer|ai)|are you real)\b/i, "I'm Hankbot, a helper bot on this page, not a person. Hank Whitfield is a real fellow who writes the guides."],
    [/\b(can you hear me|are you listening|is the mic|microphone working|starting the microphone)\b/i, "If you tapped “Turn on my microphone” and allowed it, I'm listening when the green button says the microphone is on. You can also type your question in the box."],
    [/\b(grok bot|account|sign up|referral)\b/i, "You can get Grok Bot here: [Get Grok Bot](" + REFERRAL + "). It's my referral link, and it doesn't change what you pay."],
    [/\b(scrubber|spam)\b/i, "The Spam-Call Scrubber is my $1.99 helper: a ready-made prompt you paste into Grok Bot, and it asks people-search sites to take your phone number down. The details are on [its page](" + U("spam-call-scrubber.html") + ")."],
    [/\b(scam|rip-?off|fraud|legit|legitimate|is this safe|is this real)\b/i, "You're right to be careful. This is my own small site. I'll never ask for your passwords, and nothing here charges you unless you choose to pay."],
    [/\b(refund|money back)\b/i, "If you have a question about a purchase, email me from [the Contact page](" + U("contact.html") + ") and I'll help."],
    [/\b(buy|price|cost|how much|purchase|for sale)\b/i, NOT_ON_SALE]
  ];

  function normalizeQ(text) {
    var t = String(text || "");
    t = t.replace(/[\u2018\u2019\u201C\u201D]/g, "'");
    t = t.replace(/\b(hank ?pot|hancock|hank bot)\b/i, "hankbot");
    t = t.replace(/\bbought\b/i, "buy");
    t = t.replace(/\bbuying\b/i, "buy");
    return t;
  }
  var EBOOK_DOWNLOAD_REPLY = "After you pay, Stripe emails a receipt to the address you used at checkout. There isn't a download button on this page. The confirmation page says your ebook download link will be emailed from hello@hankwhitfield.com. Check that inbox and your spam folder, and if you don't see it, write to hello@hankwhitfield.com.";
  function ebookDownloadAnswer(text) {
    var t = normalizeQ(text);
    var ebookish = /\b(ebook|e-book|e book|kindle|epub)\b/i.test(t) || (/\bbooks?\b/i.test(t) && /\b(download|downloaded)\b/i.test(t));
    if (ebookish && /\b(how long|how soon|when|where|download|downloaded|email|link|get|take|wait|hours?)\b/i.test(t)) return EBOOK_DOWNLOAD_REPLY;
    return null;
  }
  function pageAnswer(text) {
    if (IS_SCRUBBER) return null;
    text = normalizeQ(text);
    var ebook = ebookDownloadAnswer(text);
    if (ebook) return ebook;
    var lists = [PAGE.answers, SHARED];
    for (var l = 0; l < lists.length; l++) {
      for (var i = 0; i < lists[l].length; i++) {
        if (lists[l][i][0].test(text)) return lists[l][i][1];
      }
    }
    var intent = localIntent(text);
    if (intent) return URL_BASE ? intent.reply.replace(/\]\(([\w.-]+\.html)/g, "](/$1") : intent.reply;
    return null;
  }


  var FALLBACK_REPLY = "That's a good one, and I want to get it right instead of guessing. Leave your name and an email or phone number, and pick how you'd like Hank to get back to you. Email is the usual way.";
  function mockAnswer(text) {
    text = normalizeQ(text);
    if (!IS_SCRUBBER) return pageAnswer(text) || FALLBACK_REPLY;
    var ebook = ebookDownloadAnswer(text);
    if (ebook) return ebook;
    var intent = localIntent(text);
    if (intent) return intent.reply;
    if (/\b(what( is|'?s)? your name|who are you|what are you called|are you hankbot|(hey|hi|hello) hankbot)\b/i.test(text)) {
      return "I'm Hankbot, a little helper on Hank Whitfield's page. I can answer questions about this site and the Spam-Call Scrubber. Hank himself is a real person; I'm the bot on the page.";
    }
    if (/\b(scam|rip-?off|fraud|legit|legitimate|is this safe|is this real)\b/i.test(text)) {
      return "You're right to ask. This is Hank Whitfield's own little $1.99 helper, sold one time — not a monthly club and not a phone call from a stranger. You get a copy-and-paste prompt after you pay, and you run it yourself in your own Grok Bot account.";
    }
    if (/\b(landline|land line|home phone)\b/i.test(text)) {
      return "Yes — it works with the phone number itself, whether that's a cell phone or a landline. The helper asks people-search sites to take that number down.";
    }
    if (/\b(are you a (robot|bot|computer|ai)|are you real)\b/i.test(text)) {
      return "I'm Hankbot — a helper bot on this page, not a person. Hank Whitfield is a real fellow who writes the guides.";
    }
    if (/\b(do i need a computer|need a computer)\b/i.test(text)) {
      return "A computer is handy, but a tablet works just as well. A phone can work if you can copy and paste. You will need a Grok Bot account, and about 10 minutes to get started.";
    }
    if (/\b(can you hear me|are you listening)\b/i.test(text)) {
      return "If you tapped “Turn on my microphone” and allowed it, I'm listening when the green button says the microphone is on. You can also type your question in the box.";
    }
    if (/\b(subscription|every month|monthly)\b/i.test(text)) {
      return "No monthly fee. The Spam-Call Scrubber is $1.99, one time. That's the whole price.";
    }
    if (/\b(price|cost|how much|99|dollar)\b/i.test(text)) {
      return "The Spam-Call Scrubber is a dollar ninety-nine, one time. Tap Buy when you're ready, or ask me to open the payment choices.";
    }
    if (/\b(more than one|multiple (phone )?numbers?|other (phone )?numbers?|another (phone )?number|other phones?)\b/i.test(text) || /\b(mom and dad|brother'?s|sister'?s|spouse|parent'?s?|everybody'?s number)\b/i.test(text)) {
      return "Yes. It works for more than one phone number. You can use it for your phone, your mom and dad's phones, your brother's, your sister's. I put in everybody's number I could think of, so their spam calls would drop too. Just get their OK first.";
    }
    if (/\b(what is it|what's this|pitch|scrubber|spam)\b/i.test(text)) {
      return "Spam-Call Scrubber is a ready-made prompt you paste into Grok Bot. Grok Bot then looks for your phone number on people-search sites and asks them to take it down. I used to get five to eight spam calls a day. Now I get maybe one or two, and not even every day. The full prompt comes after you buy — I keep it off this page on purpose.";
    }
    if (/\b(prompt|the text|copy and paste)\b/i.test(text)) {
      return "The copy-and-paste prompt comes after you buy. I keep it off this page so only folks who pay can use it. Tap Buy — a dollar ninety-nine, one time — when you're ready.";
    }
    if (/\b(grok bot|account|sign up|referral)\b/i.test(text)) {
      return "You'll need a Grok Bot account to use the prompt. You can get it here: [Get Grok Bot](" + REFERRAL + "). That does not change the price you pay.";
    }
    if (/\b(refund|money back)\b/i.test(text)) {
      return "If you have a question about a purchase, email me from [the Contact page](contact.html) and I'll help.";
    }
    return "That's a good one, and I want to get it right instead of guessing. Leave your name and an email or phone number, and pick how you'd like Hank to get back to you. Email is the usual way.";
  }

  function applyIntent(intent) {
    if (!intent) return;
    if (intent.nav === "pay") openPay();
    if (intent.href && /\b(take me|go to|open|show me|navigate)\b/i.test(inputEl && inputEl.value || "")) {
      /* only auto-navigate on clear go-to phrasing from the typed/spoken text; links are always shown */
    }
  }

  function maybeNavigate(text, intent) {
    if (!intent) return;
    if (intent.nav === "pay") { openPay(); return; }
    if (intent.href && /\b(take me|go (to|home)|open|navigate|show me the)\b/i.test(text)) {
      window.location.href = intent.href;
    }
  }

  function currentPage() {
    var path = (location.pathname || "").split("/").pop();
    return path || "index.html";
  }

  function submitQuestion(raw) {
    var text = String(raw || "").trim();
    if (!text) return;
    inputEl.value = "";
    stopSpeech(true);
    addMessage("you", "<p>" + escapeHtml(text) + "</p>");
    var thinking = addMessage("thinking", "<p>Let me think…</p>");
    var localRead = /\b(read (me )?(the |this )?(page|pitch)|tell me about (it|this|the page))\b/i.test(text);

    function finish(reply, meta) {
      meta = meta || {};
      if (thinking && thinking.parentNode) thinking.remove();
      reply = String(reply || "").replace(/\u2122/g, "").replace(/\bHankbot\s+TM\b/gi, "Hankbot");
      addMessage("hank", "<p>" + linkify(reply).replace(/\n/g, "</p><p>") + "</p>");
      var nav = meta.nav || (localIntent(text) && localIntent(text).nav);
      if (nav === "pay" && IS_SCRUBBER) openPay();
      if (meta.answer_type === "needs-research" || meta.answer_type === "rate-limit-day" || meta.show_followup) showFollowupForm(text);
      var replyParts = chunkText(speakPlain(reply.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1").replace(/https?:\/\/\S+/g, "")));
      if (nav === "read" || localRead) {
        if (!muted) speakQueue(replyParts);
        readPitch({ append: true });
      } else if (!muted) {
        speakQueue(replyParts);
      }
    }

    fetch(U("chat.php"), {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ message: text, page: currentPage() })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        var j = res.j || {};
        var reply = j.reply || j.message || "";
        var type = j.answer_type || "";
        /* v16: chat.php's built-in (mock) answers are written for the scrubber page; on other pages prefer this page's own answer */
        if (!IS_SCRUBBER && res.ok && /^mock/.test(j.mode || "")) {
          var pa = pageAnswer(text);
          if (pa) { reply = pa; type = "instant"; j.nav = null; }
        }
        if (!reply) {
          reply = mockAnswer(text);
          type = type || "instant";
        }
        if (!type && reply.indexOf("Leave your name and an email") !== -1) type = "needs-research";
        if (j.show_followup || type === "rate-limit-day") type = "rate-limit-day";
        finish(reply, { answer_type: type, nav: j.nav, show_followup: !!(j.show_followup || type === "rate-limit-day") });
      })
      .catch(function () {
        var reply = mockAnswer(text);
        var type = (reply.indexOf("Leave your name and an email") !== -1) ? "needs-research" : "instant";
        finish(reply, { answer_type: type });
      });
  }

  function showFollowupForm(question) {
    var old = $("#hank-bot-followup", root);
    if (old && old.parentNode) old.parentNode.remove();
    var wrap = document.createElement("div");
    wrap.className = "hank-bot-msg hank hank-bot-followup-wrap";
    wrap.innerHTML =
      '<form class="hank-bot-followup" id="hank-bot-followup" novalidate>' +
        '<p class="fu-hint">Answers come by email unless you pick text or a phone call below.</p>' +
        '<label for="hank-fu-name">Your name <span class="fu-opt">(optional)</span></label>' +
        '<input type="text" id="hank-fu-name" name="name" maxlength="80" autocomplete="name">' +
        '<label for="hank-fu-email">Email <span class="fu-need">(needed for an email reply)</span></label>' +
        '<input type="text" id="hank-fu-email" name="email" maxlength="120" autocomplete="email" inputmode="email">' +
        '<label for="hank-fu-phone">Phone <span class="fu-need">(needed for a text or a call)</span></label>' +
        '<input type="text" id="hank-fu-phone" name="phone" maxlength="40" autocomplete="tel" inputmode="tel">' +
        '<p class="fu-hint" id="hank-fu-method-label">How should Hank get back to you?</p>' +
        '<label class="fu-consent"><input type="radio" name="reply_method" value="email" checked> Email</label>' +
        '<label class="fu-consent"><input type="radio" name="reply_method" value="text"> Text</label>' +
        '<label class="fu-consent"><input type="radio" name="reply_method" value="phone"> Phone call</label>' +
        '<label for="hank-fu-question">Your question</label>' +
        '<textarea id="hank-fu-question" name="question" maxlength="500" rows="2">' + escapeHtml(question) + '</textarea>' +
        '<label class="fu-consent"><input type="checkbox" id="hank-fu-consent" name="consent" value="yes"> OK to contact me about this question</label>' +
        '<div class="fu-hp" aria-hidden="true">' +
          '<label for="hank-fu-website">Website</label>' +
          '<input type="text" id="hank-fu-website" name="website" tabindex="-1" autocomplete="off">' +
        '</div>' +
        '<button type="submit" class="hank-bot-btn">Send</button>' +
        '<p class="fu-privacy">We only use this to answer your question.</p>' +
        '<p class="fu-error" id="hank-fu-error" hidden></p>' +
      '</form>';
    logEl.appendChild(wrap);
    if (root) {
      root.classList.add("has-log");
      root.classList.add("has-followup");
    }
    logEl.scrollTop = logEl.scrollHeight;
    var form = $("#hank-bot-followup", wrap);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      submitFollowup(form);
    });
    var emailField = $("#hank-fu-email", form);
    if (emailField) emailField.focus();
  }


  function showLimitOffer(reply, referral) {
    var text = reply || "You've asked some great questions! For more one-on-one help, you can get your own Grok Bot, it's like having a helper on call anytime.";
    var href = referral || REFERRAL;
    var html = "<p>" + escapeHtml(text) + "</p>" +
      '<p class="hank-bot-limit-cta"><a class="get-grok-btn" href="' + escapeHtml(href) + '" target="_blank" rel="noopener" aria-label="Get Grok Bot two weeks for free">Get Grok Bot two weeks for free</a></p>';
    if (root) root.classList.add("has-limit");
    addMessage("hank", html);
    if (!muted) speakQueue(chunkText(speakPlain(text)));
  }

  function submitFollowup(form) {
    var err = $("#hank-fu-error", form);
    function showErr(msg) {
      if (!err) return;
      err.hidden = false;
      err.textContent = msg;
    }
    if (err) { err.hidden = true; err.textContent = ""; }
    var name = ($("#hank-fu-name", form).value || "").trim();
    var email = ($("#hank-fu-email", form).value || "").trim();
    var phone = ($("#hank-fu-phone", form).value || "").trim();
    var question = ($("#hank-fu-question", form).value || "").trim();
    var consent = $("#hank-fu-consent", form).checked;
    var hp = ($("#hank-fu-website", form).value || "").trim();
    var methodEl = form.querySelector('input[name="reply_method"]:checked');
    var replyMethod = (methodEl && methodEl.value) ? methodEl.value : "email";
    if (!consent) { showErr("Please check the box if it is OK for us to contact you about this question."); return; }
    if (!email && !phone) { showErr("Please leave an email address or a phone number so Hank can get back to you."); return; }
    if (replyMethod === "email" && !email) { showErr("Please leave an email address so Hank can get back to you by email."); return; }
    if ((replyMethod === "text" || replyMethod === "phone") && !phone) { showErr("Please leave a phone number so Hank can reach you by " + (replyMethod === "text" ? "text" : "phone") + "."); return; }
    if (!question) { showErr("Please include the question you would like Hank to look into."); return; }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    fetch(U("followup.php"), {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        name: name,
        email: email,
        phone: phone,
        reply_method: replyMethod,
        question: question,
        consent: true,
        website: hp,
        page: currentPage()
      })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        var j = res.j || {};
        if (!res.ok || j.error) {
          if (btn) btn.disabled = false;
          showErr(j.error || "I had trouble sending that. Please try again.");
          return;
        }
        var wrap = form.closest(".hank-bot-followup-wrap");
        if (wrap) wrap.remove();
        if (root) root.classList.remove("has-followup");
        if (j.status === "limit") {
          showLimitOffer(j.reply, j.referral);
          return;
        }
        var reply = j.reply || "Thank you. I passed this along. Hank will get back to you by email.";
        var note = "Just so you know, here are the limits: up to ten questions a day, whether by email, text, or phone. Phone calls are up to five minutes a day, between 9 AM and 6 PM your time, Monday through Saturday, and after that we'll help by text or email for the rest of the day. Email and text have no time limit.";
        addMessage("hank", "<p>" + escapeHtml(reply) + "</p><p>" + escapeHtml(note) + "</p>");
        if (!muted) speakQueue(chunkText(speakPlain(reply + " " + note)));
      })
      .catch(function () {
        if (btn) btn.disabled = false;
        showErr("I had trouble sending that. Please try again, or use the Contact page.");
      });
  }

  function bindGestures() {
    var evts = ["pointerdown", "keydown", "touchstart"];
    evts.forEach(function (name) {
      document.addEventListener(name, function (e) {
        if (e.target && e.target.closest && e.target.closest("#hank-bot-mute, #hank-bot-stop, #hank-bot-hide")) {
          /* still counts as a gesture for unlocking, but mute/stop should not start a read if they were stopping */
          if (!gestureUnlocked) {
            gestureUnlocked = true;
            root.classList.remove("needs-gesture");
          }
          return;
        }
        onFirstGesture();
      }, { passive: true });
    });
    if (window.speechSynthesis) {
      if (speechSynthesis.onvoiceschanged !== undefined) {
        speechSynthesis.onvoiceschanged = function () { pickVoice(); };
      }
    }
  }

  function bindGrokPushButtons() {
    var PRESS_MS = 250;
    function btnFrom(e) {
      var t = e.target;
      if (!t) return null;
      if (t.closest) return t.closest(".get-grok-btn");
      return null;
    }
    function isModifiedClick(e) {
      return !!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
    }
    function press(btn) {
      if (!btn) return;
      btn.classList.add("is-pressed");
    }
    function releaseSoon(btn) {
      if (!btn) return;
      window.clearTimeout(btn._grokRelease);
      btn._grokRelease = window.setTimeout(function () {
        btn.classList.remove("is-pressed");
      }, PRESS_MS);
    }
    document.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      press(btnFrom(e));
    });
    document.addEventListener("touchstart", function (e) {
      press(btnFrom(e));
    }, { passive: true });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var el = document.activeElement;
      if (el && el.classList && el.classList.contains("get-grok-btn")) press(el);
    });
    document.addEventListener("mouseup", function (e) {
      var btn = btnFrom(e);
      if (!btn) {
        var held = document.querySelector(".get-grok-btn.is-pressed");
        if (held && !held._grokNavigating) releaseSoon(held);
      }
    });
    document.addEventListener("click", function (e) {
      var btn = btnFrom(e);
      if (!btn) return;
      var href = btn.href || btn.getAttribute("href");
      if (!href) return;
      /* Middle-click, ctrl/cmd-click, shift/alt-click: let the browser navigate now. */
      if (isModifiedClick(e) || e.button === 1) {
        releaseSoon(btn);
        return;
      }
      /* preventDefault + stopPropagation so the <a> is not focused/scrolled
         into view (that was scrolling the page to the top because #hank-bot
         is position:fixed at the end of <body>, under html { scroll-behavior:
         smooth } and overflow-x: hidden). Open the tab now, in the click
         gesture — a delayed window.open is often blocked. */
      e.preventDefault();
      e.stopPropagation();
      press(btn);
      try { if (btn.blur) btn.blur(); } catch (err) {}
      var win = window.open(href, "_blank", "noopener,noreferrer");
      if (win) {
        try { win.opener = null; } catch (err) {}
      }
      btn._grokNavigating = false;
      releaseSoon(btn);
    });
  }

  /* v28: play the short head-click line only. Does not set readerActive, does not
     touch the switch, does not queue page text, and never falls back to speechSynthesis. */
  function playHeadLine() {
    var file = clipForText(READER_HEAD_LINE);
    if (!file) return;
    queue = [];
    speaking = false;
    stopHankAudio();
    try { window.speechSynthesis.cancel(); } catch (e) {}
    usingHankAudio = true;
    headLinePlaying = true;
    ensureHankAudio();
    var url = audioUrl(file);
    var mySeq = ++clipSeq;
    currentSpeakText = READER_HEAD_LINE;
    hankAudioEl.onended = function () {
      if (mySeq !== clipSeq) return;
      headLinePlaying = false;
      speaking = false;
      usingHankAudio = false;
    };
    hankAudioEl.onerror = function () {
      if (mySeq !== clipSeq) return;
      logSpeak("mp3-error", READER_HEAD_LINE, url);
      headLinePlaying = false;
      speaking = false;
      usingHankAudio = false;
    };
    try { hankAudioEl.src = url; } catch (e) {
      logSpeak("mp3-error", READER_HEAD_LINE, url);
      headLinePlaying = false;
      speaking = false;
      usingHankAudio = false;
      return;
    }
    logSpeak("mp3-headline", READER_HEAD_LINE, url);
    var p = hankAudioEl.play();
    if (p && p.then) {
      p.then(function () {
        if (mySeq !== clipSeq) return;
        hankAudioUnlocked = true;
      }).catch(function () {
        if (mySeq !== clipSeq) return;
        logSpeak("mp3-blocked", READER_HEAD_LINE, url);
        headLinePlaying = false;
        speaking = false;
        usingHankAudio = false;
      });
    }
  }

  function ensureReaderOffer() {
    var box = document.querySelector(".hankbot-reader");
    if (!box || box.querySelector(".hankbot-reader-offer")) return;
    var p = document.createElement("p");
    p.className = "hankbot-reader-offer";
    p.innerHTML = '<a class="get-grok-btn" href="' + REFERRAL + '" target="_blank" rel="noopener" aria-label="Get Grok Bot two weeks for free">Get Grok Bot two weeks for free</a>';
    box.appendChild(p);
  }

  function bindReaderToggle() {
    ensureReaderOffer();
    var input = document.getElementById("hankbot-reader-toggle");
    var head = document.querySelector(".hankbot-reader-head");
    if (!input) return;
    try { input.checked = false; } catch (e) {}
    /* v28: head click plays only READER_HEAD_LINE, then stops. It does not start the
       reader, toggle the switch, or open the popup. If the reader is already running,
       a head click is ignored. Switch on starts the full read; switch off stops it. */
    if (head) {
      head.removeAttribute("aria-pressed");
      head.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (readerActive) return;
        playHeadLine();
      });
    }
    input.addEventListener("change", function () {
      if (input.checked) { if (!readerActive) startReader(); }
      else if (readerActive) stopSpeech(false);
    });
  }

  /* The page text the reader reads, in order, as the same strings the voice-B clips were made from. */
  function readerTexts() {
    var out = [];
    var pitched = false;
    var main = document.querySelector("main");
    if (!main) return out;
    main.querySelectorAll("h1, h2, h3, p, li, figcaption").forEach(function (el) {
      /* page copy only: no controls, labels, nav, widget or chrome */
      if (el.closest("#hank-bot, .hankbot-reader, .hankbot-corner, .cover-panel, .btn-row, .btn, .btn-soon, .price-tag, .listen-bar, .pay-overlay, nav, header, footer, button, [role=button], label, form, select, textarea, [aria-hidden=true], [hidden]")) return;
      if (el.querySelector("p, li, a.btn, button, [role=button], input, select, textarea, label")) return;
      /* textContent, not innerText: CSS uppercase (the kicker) must not change the words */
      var t = speakPlain((el.textContent || "").replace(/\s+/g, " ").trim().replace(/\b(This|this) \$1\.99\b/g, "$1 dollar-ninety-nine"));
      if (t.length > 1) {
        chunkText(t).forEach(function (c) { out.push(c); });
        if (!pitched && READER_GROK_TOPIC.test(t)) {
          out.push(READER_GROK_PITCH);
          pitched = true;
        }
      }
    });
    /* then the footer text as written, up to (not including) the Get Grok Bot line */
    var foot = document.querySelector("footer.site-footer") || document.querySelector("footer");
    var footStop = false;
    if (foot) foot.querySelectorAll("p").forEach(function (el) {
      /* stop at the Get Grok Bot line: it and everything after it (links) is not read */
      if (footStop || el.matches(".foot-refer") || el.querySelector('a[href*="grok.com/refer"]')) { footStop = true; return; }
      if (el.closest("#hank-bot, button, [role=button], label, form, [aria-hidden=true], [hidden]")) return;
      var raw = (el.textContent || "").replace(/\u00a9/g, "Copyright ").replace(/\s*\|\s*/g, ". ").replace(/\s+/g, " ").trim();
      var t = speakPlain(raw);
      if (t.length > 1) chunkText(t).forEach(function (c) { out.push(c); });
    });
    return out;
  }
  window.__hankReaderTexts = readerTexts;

  function startReader() {
    var input = document.getElementById("hankbot-reader-toggle");
    stopSpeech(true);
    pauseListen();
    if (input) input.checked = true;
    readerActive = true;
    /* Intro plays only the first time the switch is turned on in this browser
       tab session. Later ons go straight to the page text, then the outro. */
    var intro = [];
    try {
      if (!sessionStorage.getItem("hankbotReaderIntroPlayed")) {
        sessionStorage.setItem("hankbotReaderIntroPlayed", "1");
        intro = [READER_INTRO];
      }
    } catch (e) {
      intro = [READER_INTRO];
    }
    queue = intro.concat(readerTexts(), [READER_OUTRO]);
    speaking = false;
    speakNext();
  }

  function init() {
    hideListenBar();
    build();
    bindGestures();
    preloadHankAudio();
    bindGrokPushButtons();
    document.addEventListener("click", function (e) {
      if (isGrokLaunch(e.target)) hidePageFaceForGrokClick();
    }, true);
    /* Top-left HankBot reader must NOT open the helper popup.
       Popup opens only from the bottom-right #hank-bot-launcher. */
    bindReaderToggle();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
