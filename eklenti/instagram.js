// Instagram sometimes dims the page for a post but never shows the post itself.
// The same address works after a reload, so reload once when that happens.
(() => {
  const post = /^\/(?:[\w.]+\/)?(?:p|reel|tv)\/[\w-]+\/?$/;
  let path = location.pathname;
  let watching = false;
  let since = 0;
  let stuck = 0;

  function onScreen(element) {
    const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
    return width >= 150 && height >= 150 && right > 0 && bottom > 0 && left < innerWidth && top < innerHeight &&
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }

  function dims(element) {
    const { width, height } = element.getBoundingClientRect();
    if (width < innerWidth * 0.9 || height < innerHeight * 0.9) return false;
    const alpha = /^rgba\(.*,\s*([\d.]+)\)$/.exec(getComputedStyle(element).backgroundColor);
    return alpha && Number(alpha[1]) > 0.2 && element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }

  function layers() {
    return [...document.querySelectorAll("body div")].filter(element => {
      const { position } = getComputedStyle(element);
      return position === "fixed" && element.checkVisibility();
    });
  }

  setInterval(() => {
    if (location.pathname !== path) {
      path = location.pathname;
      watching = post.test(path);
      since = Date.now();
      stuck = 0;
    }
    if (!watching || document.hidden) return;
    const fixed = layers();
    const loaded = [...fixed, ...document.querySelectorAll('[role="dialog"]')]
      .some(layer => [...layer.querySelectorAll("video,img")].some(onScreen));
    const dimmed = fixed.some(layer => dims(layer) || [...layer.querySelectorAll("div")].some(dims));
    if (loaded || !dimmed && Date.now() - since > 2000) {
      watching = false;
      return;
    }
    stuck = dimmed ? stuck + 1 : 0;
    if (stuck < 7) return;
    watching = false;
    const key = "reva-reopened";
    try {
      const last = JSON.parse(sessionStorage.getItem(key));
      if (last?.path === path && Date.now() - last.time < 60000) return;
      sessionStorage.setItem(key, JSON.stringify({ path, time: Date.now() }));
    } catch { return; }
    location.reload();
  }, 700);
})();
