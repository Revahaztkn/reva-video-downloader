importScripts("links.js");

const qualities = [480, 720, 1080, 0];
let historyWrites = Promise.resolve();
let downloads = 0;
let updating = false;

function saveHistory(file, url, quality) {
  historyWrites = historyWrites.catch(() => {}).then(async () => {
    const { history = [] } = await chrome.storage.local.get("history");
    await chrome.storage.local.set({ history: [{ file, url, quality, date: Date.now() }, ...history].slice(0, 30) });
  });
  return historyWrites;
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "video-download") return;
  const page = port.sender?.url;
  if (!page) return;
  const popup = page === chrome.runtime.getURL("popup.html");
  const domain = new URL(page).hostname.split(".").slice(-2).join(".");
  let available = true;
  let requested = false;
  const send = result => { if (available) port.postMessage(result); };
  port.onDisconnect.addListener(() => { available = false; });

  port.onMessage.addListener(request => {
    if (requested) return;
    requested = true;
    const action = request?.action || "download";
    const url = typeof request?.url === "string" ? videoLink(request.url) : null;
    const target = url && new URL(url).hostname.split(".").slice(-2).join(".");
    const current = domain === "twitter.com" ? "x.com" : domain;
    const fileAction = ["open", "folder"].includes(action);
    const validSource = url && (popup || port.sender.tab && target === current);
    if (!(action === "download" && validSource && qualities.includes(request.quality) ||
          popup && (action === "preview" && url || action === "update" ||
            fileAction && typeof request.file === "string" && request.file.length <= 250))) {
      send({ error: "Bu işlem veya video bağlantısı desteklenmiyor." });
      return;
    }
    if (action === "update" && downloads) {
      send({ error: "Güncellemeden önce indirmelerin bitmesini bekle." });
      return;
    }
    if (updating && ["download", "preview", "update"].includes(action)) {
      send({ error: "İndirme yardımcısı güncelleniyor. Biraz sonra tekrar dene." });
      return;
    }
    if (action === "update") updating = true;
    const readsDownloader = action === "download" || action === "preview";
    if (readsDownloader) downloads++;
    const host = chrome.runtime.connectNative("com.yesilvideo.downloader");
    let answered = false;
    host.onMessage.addListener(async result => {
      if (result.stage) {
        send(result);
        return;
      }
      answered = true;
      if (result.file && action === "download") {
        try { await saveHistory(result.file, url, request.quality); }
        catch { result.historyError = true; }
      } else if (result.ok && action === "download") {
        result.legacy = true;
      }
      send(result);
    });
    host.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message;
      if (readsDownloader) downloads--;
      if (action === "update") updating = false;
      if (answered) return;
      send({ error: error && /not found|forbidden|access/i.test(error)
        ? "Windows yardımcısını kurmak için bu sürümdeki Kur.cmd dosyasını çalıştır."
        : "Yardımcı bağlantısı kesildi. Bu sürümdeki Kur.cmd dosyasını çalıştırıp tekrar dene." });
    });
    host.postMessage({ action, url, quality: request.quality, vertical: request.vertical === true, file: request.file });
  });
});

// While a tab is captured, Chrome keeps fullscreen video inside the tab. Expand the window as well.
let windowChanges = Promise.resolve();
chrome.tabCapture.onStatusChanged.addListener(({ tabId, status, fullscreen }) => {
  windowChanges = windowChanges.then(async () => {
    const key = "fullscreen-" + tabId;
    const { [key]: saved } = await chrome.storage.session.get(key);
    if (status === "active" && fullscreen) {
      if (saved) return;
      const { windowId } = await chrome.tabs.get(tabId);
      const { state } = await chrome.windows.get(windowId);
      if (state === "fullscreen") return;
      await chrome.storage.session.set({ [key]: { windowId, state } });
      await chrome.windows.update(windowId, { state: "fullscreen" });
    } else if (saved) {
      await chrome.storage.session.remove(key);
      await chrome.windows.update(saved.windowId, { state: saved.state });
    }
  }).catch(() => {});
});

async function fetchStyle(url) {
  if (!/^https?:$/.test(parseUrl(url)?.protocol ?? "")) return null;
  const response = await fetch(url, { credentials: "omit" });
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !/^(text\/css|image\/)/i.test(type)) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 5e6) return null;
  let data = "";
  for (let start = 0; start < bytes.length; start += 32768) data += String.fromCharCode(...bytes.subarray(start, start + 32768));
  return { type, data: btoa(data) };
}

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (!sender.tab) return;
  if (request?.type === "dark-engine") {
    chrome.scripting.executeScript({
      target: { tabId: sender.tab.id, frameIds: [sender.frameId] }, files: ["darkreader.js"], injectImmediately: true
    }).then(() => respond(true), () => respond(false));
    return true;
  }
  if (request?.type === "dark-fetch") {
    fetchStyle(request.url).then(respond, () => respond(null));
    return true;
  }
});
