(() => {
  const states = new Map();
  const roots = new WeakSet();
  let settings;
  let rule;
  let lastSpeed = null;
  let running = false;
  let recent;
  let raf;
  let dirty = true;
  let style;

  const round = value => Math.round(value * 100) / 100;
  const clamp = value => Math.min(16, Math.max(0.07, round(value)));

  function save(values) {
    // The extension may have been reloaded while this page stayed open.
    try { chrome.storage.local.set(values).catch(() => {}); } catch {}
  }

  function initialSpeed() {
    if (rule?.speed) return rule.speed;
    return settings.remember ? lastSpeed : null;
  }

  function apply(state) {
    const { media, target } = state;
    if (target === null || Math.abs(media.playbackRate - target) < 0.001) return;
    try { media.playbackRate = target; } catch { state.target = null; }
  }

  function setSpeed(state, value) {
    state.target = clamp(value);
    state.guard = performance.now() + 1000;
    state.retries = 5;
    apply(state);
    showSpeed(state);
    flash(state);
  }

  function showSpeed(state) {
    state.label.textContent = state.media.playbackRate.toFixed(2);
  }

  function flash(state) {
    clearTimeout(state.timer);
    state.flashing = true;
    state.timer = setTimeout(() => { state.flashing = false; schedule(); }, 1500);
    schedule();
  }

  function onMediaEvent(event) {
    const state = states.get(event.currentTarget);
    if (!state) return;
    const { media } = state;
    if (event.type === "ratechange") {
      const rate = media.playbackRate;
      if (state.target !== null && rate > 0 && Math.abs(rate - state.target) > 0.001) {
        // Players reset the rate right after a change or a new source. Later changes come from the site's own menu.
        if (performance.now() < state.guard && state.retries-- > 0) apply(state);
        else state.target = rate;
      }
      showSpeed(state);
      return;
    }
    if (event.type === "emptied") {
      state.target = initialSpeed();
      state.previous = null;
      state.marker = null;
    }
    if (event.type === "playing") recent = state;
    state.guard = performance.now() + 1000;
    state.retries = 5;
    apply(state);
    schedule();
  }

  const mediaEvents = ["ratechange", "emptied", "loadedmetadata", "playing"];

  function add(media) {
    if (states.has(media) || media.localName === "audio" && !settings.audio) return;
    const host = document.createElement("reva-speed");
    host.dataset.site = location.hostname.replace(/^www\./, "");
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = `
      <style>
        :host { all:initial; position:fixed; z-index:2147483646; margin:0; padding:0; border:0; background:none;
          overflow:visible; width:max-content; height:max-content; inset:auto; pointer-events:none; }
        :host([hidden]) { display:none !important; }
        .box { display:flex; align-items:center; gap:3px; padding:3px 6px; border-radius:6px; background:#000; color:#fff;
          font:600 var(--size)/1.3 system-ui,sans-serif; opacity:var(--opacity); pointer-events:auto; user-select:none; }
        .box:hover, .box:focus-within, .box.flash { opacity:.9; }
        .label { cursor:grab; touch-action:none; font-variant-numeric:tabular-nums; }
        .buttons { display:none; gap:3px; }
        .box:hover .buttons, .box:focus-within .buttons { display:flex; }
        button { min-width:1.7em; padding:0 4px; border:0; border-radius:4px; background:#ffffff30; color:#fff; font:inherit; cursor:pointer; }
        button:hover { background:#ffffff60; }
      </style>
      <div class="box"><span class="label" title="Taşımak için sürükle"></span><span class="buttons">
        <button type="button" data-action="rewind" aria-label="Geri sar">«</button>
        <button type="button" data-action="slower" aria-label="Yavaşlat">−</button>
        <button type="button" data-action="faster" aria-label="Hızlandır">+</button>
        <button type="button" data-action="advance" aria-label="İleri sar">»</button>
        <button type="button" data-action="hide" aria-label="Göstergeyi gizle">×</button>
      </span></div>`;
    const state = {
      media, host, label: shadow.querySelector(".label"), box: shadow.querySelector(".box"),
      target: initialSpeed(), previous: null, marker: null, visible: !settings.hidden,
      dx: 0, dy: 0, guard: performance.now() + 1000, retries: 5
    };
    host.hidden = true;
    for (const type of ["click", "dblclick", "pointerdown", "pointerup", "mousedown", "mouseup"]) {
      host.addEventListener(type, event => event.stopPropagation());
    }
    shadow.querySelector(".buttons").addEventListener("click", event => {
      const action = event.target.dataset?.action;
      if (!action) return;
      event.target.blur();
      if (action === "hide") {
        state.visible = false;
        state.flashing = false;
        schedule();
      } else {
        run(action, settings.shortcuts.find(item => item.action === action)?.value ?? speedDefaults.shortcuts.find(item => item.action === action).value, state);
      }
    });
    state.label.addEventListener("pointerdown", event => {
      const start = { x: event.clientX - state.dx, y: event.clientY - state.dy };
      state.label.setPointerCapture(event.pointerId);
      const move = item => {
        state.dx = item.clientX - start.x;
        state.dy = item.clientY - start.y;
        schedule();
      };
      state.label.addEventListener("pointermove", move);
      state.label.addEventListener("lostpointercapture", () => state.label.removeEventListener("pointermove", move), { once: true });
    });
    mediaEvents.forEach(type => media.addEventListener(type, onMediaEvent));
    states.set(media, state);
    if (!media.paused) recent = state;
    apply(state);
    showSpeed(state);
  }

  function remove(state) {
    clearTimeout(state.timer);
    mediaEvents.forEach(type => state.media.removeEventListener(type, onMediaEvent));
    state.host.remove();
    states.delete(state.media);
    if (recent === state) recent = undefined;
  }

  function scan(root) {
    for (const media of root.querySelectorAll("video,audio")) add(media);
  }

  // Many players keep their video inside a shadow root, which the page observer cannot see.
  function deepScan(root) {
    scan(root);
    for (const element of root.querySelectorAll("*")) {
      // Chrome throws for SVG and MathML elements, which cannot host a shadow root anyway.
      if (!(element instanceof HTMLElement)) continue;
      const shadow = element.shadowRoot || chrome.dom?.openOrClosedShadowRoot(element);
      if (!shadow || element.localName === "reva-speed") continue;
      if (!roots.has(shadow)) {
        roots.add(shadow);
        observer.observe(shadow, { childList: true, subtree: true });
      }
      deepScan(shadow);
    }
  }

  const observer = new MutationObserver(records => {
    if (!running) return;
    dirty = true;
    for (const { addedNodes } of records) {
      for (const node of addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches("video,audio")) add(node);
        else if (node.firstElementChild) scan(node);
      }
    }
    if (states.size) schedule();
  });

  function contains(outer, node) {
    for (; node; node = node.getRootNode().host) if (outer.contains(node)) return true;
    return false;
  }

  function place() {
    raf = undefined;
    const fullscreen = document.fullscreenElement;
    const occupied = new Set();
    for (const state of [...states.values()]) {
      const { media, host } = state;
      if (!media.isConnected) {
        remove(state);
        continue;
      }
      const bounds = (state.visible || state.flashing) && (!fullscreen || contains(fullscreen, media)) && videoBounds(media);
      const x = bounds && Math.round(bounds.left + 10 + state.dx);
      const y = bounds && Math.round((media.localName === "audio" ? Math.max(0, bounds.top - 28) : bounds.top + 10) + state.dy);
      if (!bounds || occupied.has(x + ":" + y)) {
        host.hidden = true;
        continue;
      }
      occupied.add(x + ":" + y);
      const parent = media.closest("dialog[open]") || document.documentElement;
      if (host.parentNode !== parent) parent.append(host);
      host.hidden = false;
      // A popover sits in the top layer, so it stays above any fullscreen element, even a bare video.
      if (fullscreen !== state.fullscreen) {
        if (host.matches(":popover-open")) host.hidePopover();
        host.popover = fullscreen ? "manual" : null;
        if (fullscreen) host.showPopover();
        state.fullscreen = fullscreen;
      } else if (fullscreen && !host.matches(":popover-open")) {
        host.showPopover();
      }
      host.style.left = x + "px";
      host.style.top = y + "px";
      host.style.setProperty("--opacity", settings.opacity);
      host.style.setProperty("--size", settings.size + "px");
      state.box.classList.toggle("flash", Boolean(state.flashing));
    }
  }

  function schedule() {
    if (raf === undefined && running) raf = requestAnimationFrame(place);
  }

  function current() {
    const list = [...states.values()].filter(({ media }) => media.isConnected);
    const area = ({ media }) => {
      const bounds = videoBounds(media);
      return bounds ? (bounds.right - bounds.left) * (bounds.bottom - bounds.top) : 0;
    };
    const playing = list.filter(({ media }) => !media.paused).sort((a, b) => area(b) - area(a));
    return playing[0] || list.includes(recent) && recent || list.sort((a, b) => area(b) - area(a))[0];
  }

  function seek(state, time) {
    // Netflix stops playback with an error when another script changes the position.
    if (/(^|\.)netflix\.com$/.test(location.hostname)) return;
    const { media } = state;
    media.currentTime = Math.max(0, Number.isFinite(media.duration) ? Math.min(media.duration, time) : time);
    flash(state);
  }

  function run(action, value, only) {
    const state = only || current();
    if (!state) return false;
    const { media } = state;
    const speed = next => {
      for (const item of only ? [only] : states.values()) setSpeed(item, next);
      lastSpeed = clamp(next);
      if (settings.remember) save({ speedLast: lastSpeed });
    };
    const toggle = next => {
      const now = round(media.playbackRate);
      const back = state.previous ?? 1;
      if (Math.abs(now - next) < 0.005) speed(back);
      else {
        state.previous = now;
        speed(next);
      }
    };
    switch (action) {
      case "slower": speed(media.playbackRate - value); break;
      case "faster": speed(media.playbackRate + value); break;
      case "reset": case "preferred": toggle(value); break;
      case "rewind": seek(state, media.currentTime - value); break;
      case "advance": seek(state, media.currentTime + value); break;
      case "mark": state.marker = media.currentTime; flash(state); break;
      case "jump": if (state.marker !== null) seek(state, state.marker); break;
      case "pause": if (media.paused) media.play().catch(() => {}); else media.pause(); break;
      case "muted": media.muted = !media.muted; break;
      case "softer": media.volume = Math.max(0, media.volume - value / 100); break;
      case "louder": media.volume = Math.min(1, media.volume + value / 100); break;
      case "display": {
        const visible = !state.visible;
        for (const item of states.values()) {
          item.visible = visible;
          item.flashing = false;
        }
        schedule();
      }
    }
    return true;
  }

  window.addEventListener("keydown", event => {
    if (!running || !states.size || !event.key || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const target = event.composedPath()[0];
    if (target?.isContentEditable || target?.matches?.("input:not([type=range],[type=button],[type=checkbox],[type=radio]),textarea,select,[role=textbox]")) return;
    const shortcut = settings.shortcuts.find(({ key }) => key && key === event.key.toLowerCase());
    if (!shortcut) return;
    const repeatable = ["slower", "faster", "rewind", "advance", "softer", "louder"].includes(shortcut.action);
    if (event.repeat && !repeatable) return;
    if (run(shortcut.action, shortcut.value) && settings.exclusive) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  function configure(next) {
    settings = next;
    rule = matchingRule(settings.rules, location);
    running = settings.enabled && !rule?.disable;
    if (!running) {
      for (const state of [...states.values()]) remove(state);
    } else {
      for (const state of [...states.values()]) {
        if (state.media.localName === "audio" && !settings.audio) remove(state);
        else state.visible = !settings.hidden;
      }
      deepScan(document);
    }
    style?.remove();
    style = undefined;
    if (running && settings.css.trim()) {
      style = Object.assign(document.createElement("style"), { textContent: settings.css });
      (document.head || document.documentElement)?.append(style);
    }
    schedule();
  }

  (async () => {
    const stored = await chrome.storage.local.get("speedLast");
    lastSpeed = stored.speedLast ?? null;
    const loaded = await loadSpeedSettings();
    observer.observe(document, { childList: true, subtree: true });
    configure(loaded);
    chrome.storage.onChanged.addListener(changes => {
      if (changes.speedLast) lastSpeed = changes.speedLast.newValue ?? null;
      if (changes.speed) configure({ ...speedDefaults, ...changes.speed.newValue });
    });
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    document.addEventListener("fullscreenchange", schedule);
    setInterval(() => { if (states.size) schedule(); }, 500);
    setInterval(() => {
      if (!running || !dirty || document.hidden) return;
      dirty = false;
      deepScan(document);
      schedule();
    }, 2000);
  })();
})();
