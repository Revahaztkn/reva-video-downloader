const speedActions = {
  slower: { label: "Yavaşlat", unit: true }, faster: { label: "Hızlandır", unit: true },
  rewind: { label: "Geri sar (sn)", unit: true }, advance: { label: "İleri sar (sn)", unit: true },
  reset: { label: "Hızı sıfırla", unit: true }, preferred: { label: "Tercih edilen hız", unit: true },
  display: { label: "Göstergeyi göster/gizle" }, mark: { label: "İşaret koy" }, jump: { label: "İşarete git" },
  pause: { label: "Oynat/duraklat" }, muted: { label: "Sesi kapat/aç" },
  softer: { label: "Sesi kıs (%)", unit: true }, louder: { label: "Sesi aç (%)", unit: true }
};

const speedDefaults = {
  enabled: true,
  shortcuts: [
    { action: "slower", key: "s", value: 0.1 }, { action: "faster", key: "d", value: 0.1 },
    { action: "rewind", key: "z", value: 10 }, { action: "advance", key: "x", value: 10 },
    { action: "reset", key: "r", value: 1 }, { action: "preferred", key: "g", value: 1.8 },
    { action: "display", key: "v" }, { action: "mark", key: "m" }, { action: "jump", key: "j" }
  ],
  audio: true,
  remember: false,
  hidden: false,
  exclusive: false,
  opacity: 0.3,
  size: 14,
  rules: ["imgur.com", "teams.microsoft.com", "meet.google.com"].map(pattern => ({ pattern, disable: true, speed: null })),
  css: ""
};

async function loadSpeedSettings() {
  const { speed } = await chrome.storage.local.get("speed");
  return { ...speedDefaults, ...speed };
}

function rulePattern(pattern) {
  const regex = /^\/(.+)\/([a-z]*)$/.exec(pattern);
  return regex ? new RegExp(regex[1], regex[2].replace(/[gy]/g, "")) : null;
}

function matchingRule(rules, page) {
  return rules.find(({ pattern }) => {
    try {
      const regex = rulePattern(pattern);
      if (regex) return regex.test(page.hostname) || regex.test(page.href);
    } catch { return false; }
    const domain = pattern.toLowerCase().replace(/^www\./, "");
    return domain && (page.hostname === domain || page.hostname.endsWith("." + domain));
  });
}
