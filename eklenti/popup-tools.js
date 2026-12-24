const slider = document.querySelector("#volume-slider");
const volumeStatus = document.querySelector("#volume-status");
const resetVolume = document.querySelector("#volume-reset");
const modeButtons = [...document.querySelectorAll("[data-mode]")];
const dark = document.querySelector("#dark");
const invertWheel = document.querySelector("#invert-wheel");
const speedEnabled = document.querySelector("#speed-enabled");
const activeTab = chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => tab);
let mode = "default";
let working = false;
let pending = false;

function showVolume() {
  document.querySelector("#volume-value").textContent = "%" + slider.value;
  modeButtons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
  resetVolume.disabled = slider.value === "100" && mode === "default";
}

async function hasPlayer() {
  return (await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] })).length > 0;
}

function player(request) {
  return chrome.runtime.sendMessage({ target: "offscreen", ...request });
}

async function captured() {
  return await hasPlayer() ? (await player({ type: "list" })).tabs : [];
}

async function applyVolume() {
  const tab = await activeTab;
  const tabs = await captured();
  const active = tabs.some(({ tabId }) => tabId === tab.id);
  const volume = Number(slider.value);
  if (volume === 100 && mode === "default") {
    // Release the tab instead of passing its audio through unchanged.
    if (active) await player({ type: "stop", tabId: tab.id });
    if (tabs.length === Number(active) && await hasPlayer()) await chrome.offscreen.closeDocument();
    return;
  }
  let streamId;
  if (!active) {
    streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    if (!await hasPlayer()) {
      await chrome.offscreen.createDocument({
        url: "offscreen.html", reasons: ["USER_MEDIA"], justification: "Sekmenin sesini yükseltmek için."
      });
    }
  }
  const result = await player({ type: "set", tabId: tab.id, streamId, volume, mode });
  if (result.error) throw new Error(result.error);
}

// Dragging sends many changes. Apply them one at a time and always finish with the latest.
async function changeVolume() {
  showVolume();
  pending = true;
  if (working) return;
  working = true;
  while (pending) {
    pending = false;
    try {
      await applyVolume();
      volumeStatus.textContent = "";
    } catch (error) {
      volumeStatus.textContent = /active stream/i.test(error.message)
        ? "Bu sekmenin sesini başka bir eklenti kullanıyor. Volume Master gibi eklentileri kapatıp tekrar dene."
        : /cannot be captured|not been invoked|chrome pages/i.test(error.message)
          ? "Tarayıcının kendi sayfalarında ses değiştirilemez." : "Ses değiştirilemedi: " + error.message;
      pending = false;
      slider.value = "100";
      mode = "default";
      showVolume();
    }
  }
  working = false;
  void showPlaying();
}

async function showPlaying() {
  const levels = new Map((await captured()).map(tab => [tab.tabId, tab.volume]));
  const playing = (await chrome.tabs.query({})).filter(tab => tab.audible || levels.has(tab.id));
  const items = playing.map(tab => {
    const button = document.createElement("button");
    button.textContent = (levels.has(tab.id) ? "%" + levels.get(tab.id) + " · " : "") + (tab.title || "Sekme");
    button.title = tab.title || "";
    button.addEventListener("click", async () => {
      await chrome.tabs.update(tab.id, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      window.close();
    });
    const item = document.createElement("li");
    item.append(button);
    return item;
  });
  if (!items.length) items.push(Object.assign(document.createElement("li"), { textContent: "Şu anda ses çalan sekme yok." }));
  document.querySelector("#playing").replaceChildren(...items);
}

slider.addEventListener("input", changeVolume);
document.querySelector("#volume").addEventListener("wheel", event => {
  if (event.target.closest("#playing") || !event.deltaY) return;
  event.preventDefault();
  const up = event.deltaY < 0 !== invertWheel.checked;
  slider.value = String(Number(slider.value) + (up ? 10 : -10));
  void changeVolume();
}, { passive: false });
modeButtons.forEach(button => button.addEventListener("click", () => {
  mode = button.dataset.mode;
  void changeVolume();
}));
resetVolume.addEventListener("click", () => {
  slider.value = "100";
  mode = "default";
  void changeVolume();
});

function saveUi() {
  document.body.classList.toggle("dark", dark.checked);
  void chrome.storage.local.set({ ui: { dark: dark.checked, invertWheel: invertWheel.checked } });
}
dark.addEventListener("change", saveUi);
invertWheel.addEventListener("change", saveUi);
speedEnabled.addEventListener("change", async () => {
  await chrome.storage.local.set({ speed: { ...await loadSpeedSettings(), enabled: speedEnabled.checked } });
});
document.querySelector("#speed-options").addEventListener("click", () => chrome.runtime.openOptionsPage());

(async () => {
  const { ui = {} } = await chrome.storage.local.get("ui");
  dark.checked = Boolean(ui.dark);
  invertWheel.checked = Boolean(ui.invertWheel);
  document.body.classList.toggle("dark", dark.checked);
  speedEnabled.checked = (await loadSpeedSettings()).enabled;
  const tab = await activeTab;
  const state = (await captured()).find(({ tabId }) => tabId === tab?.id);
  if (state) {
    slider.value = String(state.volume);
    mode = state.mode;
  }
  showVolume();
  await showPlaying();
})();

(async () => {
  const enabled = document.querySelector("#page-dark-enabled");
  const off = document.querySelector("#page-dark-off");
  const site = document.querySelector("#page-dark-site");
  const address = parseUrl((await activeTab)?.url);
  const host = /^https?:$/.test(address?.protocol ?? "") ? address.hostname : "";
  const { pageDark = {} } = await chrome.storage.local.get("pageDark");
  const sites = new Set(pageDark.off);
  enabled.checked = Boolean(pageDark.enabled);
  off.checked = sites.has(host);
  site.querySelector("span").textContent = host + " sitesinde kapat";
  const show = () => { site.hidden = !host || !enabled.checked; };
  function savePageDark() {
    if (off.checked) sites.add(host);
    else sites.delete(host);
    show();
    void chrome.storage.local.set({ pageDark: { enabled: enabled.checked, off: [...sites] } });
  }
  enabled.addEventListener("change", savePageDark);
  off.addEventListener("change", savePageDark);
  show();
})();
