(() => {
  if (!/html/.test(document.contentType)) return;
  const key = "reva-dark";
  // Dark Reader replaces sendMessage with a version that returns no answer, so keep the original.
  const send = chrome.runtime.sendMessage.bind(chrome.runtime);
  const logos = new Map();
  let enabled = false;
  let active = false;
  let before = new Map();
  let run = 0;

  const remembered = () => { try { return sessionStorage.getItem(key); } catch { return null; } };
  const remember = value => { try { sessionStorage.setItem(key, value); } catch {} };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  async function load(url) {
    if (new URL(url, location.href).origin === location.origin) return fetch(url);
    const file = await send({ type: "dark-fetch", url });
    if (!file?.data) throw new Error("Stil dosyası alınamadı.");
    return new Response(Uint8Array.from(atob(file.data), char => char.charCodeAt(0)), { headers: { "content-type": file.type } });
  }

  async function darken() {
    if (!globalThis.DarkReader) {
      const loaded = await send({ type: "dark-engine" });
      if (!loaded || !globalThis.DarkReader) return false;
      DarkReader.setFetchMethod(load);
    }
    if (!enabled) return false;
    DarkReader.enable({ darkSchemeBackgroundColor: "#141414", darkSchemeTextColor: "#e8e6e3" });
    active = true;
    return true;
  }

  // Dark transparent logos would vanish on a dark page because images are left untouched.
  async function isDarkLogo(image) {
    const canvas = new OffscreenCanvas(48, 48);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    let pixels;
    try {
      context.drawImage(image, 0, 0, 48, 48);
      pixels = context.getImageData(0, 0, 48, 48).data;
    } catch {
      const file = await send({ type: "dark-fetch", url: image.currentSrc });
      if (!file?.data || /svg/.test(file.type)) return false;
      const bytes = Uint8Array.from(atob(file.data), char => char.charCodeAt(0));
      const copy = new OffscreenCanvas(48, 48).getContext("2d");
      copy.drawImage(await createImageBitmap(new Blob([bytes], { type: file.type })), 0, 0, 48, 48);
      pixels = copy.getImageData(0, 0, 48, 48).data;
    }
    let solid = 0;
    let dark = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] < 100) continue;
      solid++;
      if (Math.max(pixels[index], pixels[index + 1], pixels[index + 2]) < 90) dark++;
    }
    return solid > 20 && solid < 48 * 48 * 0.8 && dark / solid > 0.8;
  }

  async function fixLogos() {
    for (const image of document.images) {
      if (!active) return;
      if (logos.has(image) || !image.complete || !image.naturalWidth || !image.height || image.height > 120) continue;
      logos.set(image, null);
      if (logos.size > 200) return;
      if (!await isDarkLogo(image).catch(() => false) || !active) continue;
      logos.set(image, image.style.filter);
      image.style.setProperty("filter", "invert(1) hue-rotate(180deg)", "important");
    }
  }

  function restore() {
    if (active) DarkReader.disable();
    active = false;
    for (const [image, filter] of logos) if (filter !== null) image.style.filter = filter;
    logos.clear();
  }

  // Readable text must stay readable. Text that was already faint is not counted.
  function readable() {
    const texts = pageColors.texts();
    let checked = 0;
    let broken = 0;
    for (const [element, contrast] of texts) {
      const original = before.get(element);
      if (original !== undefined && original < 3) continue;
      checked++;
      if (contrast < 2.2) broken++;
    }
    return broken < 3 && broken <= checked * 0.03;
  }

  async function watch(id) {
    // A page that stays white was only partly converted, which looks worse than leaving it alone.
    const good = () => readable() && !pageColors.isWhite();
    for (const delay of [1200, 2500, 5000]) {
      await wait(delay);
      if (id !== run || !active) return;
      if (document.hidden) continue;
      await fixLogos();
      if (good()) continue;
      // Styles may still be loading, so look again before giving up.
      await wait(1500);
      if (id !== run || !active) return;
      if (!good()) {
        restore();
        remember("off");
        return;
      }
    }
    remember("on");
  }

  async function start() {
    const id = ++run;
    if (remembered() === "off") return;
    if (remembered() === "on") {
      if (await darken()) void watch(id);
      return;
    }
    if (document.readyState === "loading") await new Promise(resolve => document.addEventListener("DOMContentLoaded", resolve, { once: true }));
    for (const delay of [50, 700, 1500, 3000, 6000]) {
      await wait(delay);
      if (id !== run || !enabled) return;
      if (!document.body || document.hidden) continue;
      before = pageColors.texts();
      if (before.size < 3 || !pageColors.isWhite()) continue;
      if (await darken()) void watch(id);
      return;
    }
  }

  function configure({ enabled: on = false, off = [] } = {}) {
    const next = on && !off.includes(location.hostname);
    if (next === enabled) return;
    enabled = next;
    if (enabled) {
      if (remembered() === "off") remember("");
      void start();
    } else {
      run++;
      restore();
      remember("");
    }
  }

  chrome.storage.local.get("pageDark").then(({ pageDark }) => {
    // A page that failed the check stays untouched while the tab is open.
    enabled = Boolean(pageDark?.enabled) && !pageDark.off?.includes(location.hostname);
    if (enabled) void start();
  });
  chrome.storage.onChanged.addListener(changes => { if (changes.pageDark) configure(changes.pageDark.newValue); });
})();
