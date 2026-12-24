const tabs = new Map();

function apply(tab, volume, mode) {
  Object.assign(tab, { volume, mode });
  const { context, bass, voice, gain, limiter } = tab;
  const set = (parameter, value) => parameter.setTargetAtTime(value, context.currentTime, 0.02);
  set(bass.gain, mode === "bass" ? 10 : mode === "voice" ? -8 : 0);
  set(voice.gain, mode === "voice" ? 8 : 0);
  set(gain.gain, volume / 100);
  // Limit boosted audio so loud passages do not crackle. A ratio of 1 leaves the sound untouched.
  const boosted = volume > 100 || mode !== "default";
  set(limiter.threshold, boosted ? -3 : 0);
  set(limiter.ratio, boosted ? 20 : 1);
}

function stop(tabId) {
  const tab = tabs.get(tabId);
  if (!tab) return;
  tabs.delete(tabId);
  tab.stream.getTracks().forEach(track => track.stop());
  void tab.context.close();
}

async function start(tabId, streamId) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } }
  });
  const context = new AudioContext();
  const bass = new BiquadFilterNode(context, { type: "lowshelf", frequency: 150 });
  const voice = new BiquadFilterNode(context, { type: "peaking", frequency: 2500, Q: 0.7 });
  const gain = new GainNode(context);
  const limiter = new DynamicsCompressorNode(context, { threshold: 0, ratio: 1, knee: 0, attack: 0.003, release: 0.15 });
  new MediaStreamAudioSourceNode(context, { mediaStream: stream })
    .connect(bass).connect(voice).connect(gain).connect(limiter).connect(context.destination);
  const tab = { stream, context, bass, voice, gain, limiter };
  tabs.set(tabId, tab);
  stream.getAudioTracks()[0].addEventListener("ended", () => stop(tabId));
  await context.resume();
  return tab;
}

const list = () => [...tabs].map(([tabId, { volume, mode }]) => ({ tabId, volume, mode }));

chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (request?.target !== "offscreen" || sender.url !== chrome.runtime.getURL("popup.html")) return;
  (async () => {
    if (request.type === "stop") stop(request.tabId);
    if (request.type === "set") {
      const tab = tabs.get(request.tabId) || await start(request.tabId, request.streamId);
      apply(tab, request.volume, request.mode);
    }
    return { tabs: list() };
  })().then(respond, error => respond({ error: error.message, tabs: list() }));
  return true;
});
