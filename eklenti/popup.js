const input = document.querySelector("#url");
const status = document.querySelector("#status");
const progress = document.querySelector("#progress");
const quality = document.querySelector("#default-quality");
const quick = document.querySelector("#quick");
const inspect = document.querySelector("#inspect");
const update = document.querySelector("#update");
const list = document.querySelector("#history");
const controls = [quick, inspect, update, ...document.querySelectorAll(".qualities button")];
let currentVideo;
let busy = false;

function qualityLabel(value) {
  return Number(value) === 0 ? "Orijinal" : value + "p";
}

function showPreview(video) {
  const preview = document.querySelector("#preview");
  const image = document.querySelector("#thumbnail");
  preview.hidden = !video;
  image.hidden = true;
  image.removeAttribute("src");
  if (!video) return;

  document.querySelector("#title").textContent = video.title || "Video";
  const seconds = Number.isFinite(video.duration) && video.duration > 0 ? Math.floor(video.duration) : 0;
  document.querySelector("#duration").textContent = seconds
    ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") : "";
  const thumbnail = typeof video.thumbnail === "string" && parseUrl(video.thumbnail);
  if (thumbnail?.protocol === "https:") {
    image.src = thumbnail.href;
    image.hidden = false;
  }
}
document.querySelector("#thumbnail").addEventListener("error", event => { event.target.hidden = true; });

function run(request, onProgress = () => {}) {
  return new Promise(resolve => {
    const port = chrome.runtime.connect({ name: "video-download" });
    let finished = false;
    port.onMessage.addListener(result => {
      if (result.stage) {
        onProgress(result);
        return;
      }
      finished = true;
      resolve(result);
      port.disconnect();
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (!finished) resolve({ error: "Eklenti bağlantısı kesildi." });
    });
    port.postMessage(request);
  });
}

async function execute(request, message) {
  if (busy) return null;
  busy = true;
  controls.forEach(button => { button.disabled = true; });
  status.textContent = message;
  try {
    return await run(request, result => {
      status.textContent = progressText(result);
      progress.hidden = false;
      if (Number.isFinite(result.percent)) progress.value = result.percent;
      else progress.removeAttribute("value");
    });
  } finally {
    controls.forEach(button => { button.disabled = false; });
    progress.hidden = true;
    busy = false;
  }
}

function selectedUrl() {
  const url = videoLink(input.value.trim());
  if (!url) status.textContent = "Desteklenen bir video bağlantısı gir veya video sekmesini aç.";
  return url;
}

async function download(value) {
  const url = selectedUrl();
  if (!url) return;
  const result = await execute({ action: "download", url, quality: Number(value),
    vertical: currentVideo?.url === url ? currentVideo.vertical : ["tiktok.com", "www.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"].includes(new URL(url).hostname) }, "İndiriliyor…");
  if (result) status.textContent = downloadMessage(result);
}

async function renderHistory() {
  const { history = [] } = await chrome.storage.local.get("history");
  list.replaceChildren();
  if (!history.length) {
    list.append(Object.assign(document.createElement("li"), { textContent: "Henüz indirme yok." }));
    return;
  }
  for (const { file } of history) {
    const item = document.createElement("li");
    item.append(document.createTextNode(file));
    const actions = document.createElement("div");
    actions.className = "item-actions";
    for (const [action, label] of [["open", "Dosyayı aç"], ["folder", "Klasörde göster"]]) {
      const button = document.createElement("button");
      button.textContent = label;
      button.addEventListener("click", async () => {
        const result = await run({ action, file });
        status.textContent = result.error || "";
      });
      actions.append(button);
    }
    item.append(actions);
    list.append(item);
  }
}

input.addEventListener("input", () => showPreview(null));
quick.addEventListener("click", () => download(quality.value));
for (const button of document.querySelectorAll(".qualities button")) {
  button.addEventListener("click", () => download(button.dataset.quality));
}
quality.addEventListener("change", async () => {
  quick.textContent = qualityLabel(quality.value) + " indir";
  try { await chrome.storage.local.set({ defaultQuality: Number(quality.value) }); }
  catch { status.textContent = "Kalite tercihi kaydedilemedi."; }
});
inspect.addEventListener("click", async () => {
  const url = selectedUrl();
  if (!url) return;
  const result = await execute({ action: "preview", url }, "Önizleme alınıyor…");
  if (!result || videoLink(input.value.trim()) !== url) return;
  showPreview(result.preview);
  status.textContent = result.error || (result.preview ? "" : "Önizleme için bu sürümdeki Kur.cmd dosyasını çalıştır.");
});
update.addEventListener("click", async () => {
  const result = await execute({ action: "update" }, "yt-dlp güncelleniyor…");
  if (result) status.textContent = result.version ? "yt-dlp sürümü: " + result.version : result.error;
});
chrome.storage.onChanged.addListener(changes => { if (changes.history) void renderHistory(); });

(async () => {
  const { defaultQuality = 720 } = await chrome.storage.local.get("defaultQuality");
  if ([480, 720, 1080, 0].includes(defaultQuality)) quality.value = String(defaultQuality);
  quick.textContent = qualityLabel(quality.value) + " indir";
  await renderHistory();
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;
    try {
      currentVideo = await chrome.tabs.sendMessage(tab.id, { type: "toolbar-video" }, { frameId: 0 });
    } catch {
      // The tab may not have a content script yet.
    }
    if (!currentVideo?.url && tab.url) {
      const url = videoLink(tab.url);
      if (url) currentVideo = { url, title: tab.title, vertical: new URL(url).hostname.endsWith("tiktok.com") };
    }
    if (!input.value && currentVideo) {
      input.value = currentVideo.url || "";
      showPreview(currentVideo);
    }
  } catch {
    // Pasted links are available from any tab.
  }
})();
