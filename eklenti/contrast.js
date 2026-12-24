const pageColors = (() => {
  const canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const cache = new Map();

  function parse(color) {
    if (!cache.has(color)) {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = "#000";
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
      cache.set(color, [r, g, b, a / 255]);
    }
    return cache.get(color);
  }

  const over = ([r, g, b, a], [x, y, z, w]) => {
    const alpha = a + w * (1 - a);
    return alpha ? [r * a + x * w * (1 - a), g * a + y * w * (1 - a), b * a + z * w * (1 - a)].map(value => value / alpha).concat(alpha) : [0, 0, 0, 0];
  };

  function luminance(color) {
    const [r, g, b] = color.map(value => (value /= 255) <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function pageCanvas() {
    const probe = document.createElement("i");
    probe.style.cssText = "display:none!important;color:Canvas!important";
    document.documentElement.append(probe);
    const color = parse(getComputedStyle(probe).color);
    probe.remove();
    return color;
  }

  // Returns the color behind a point, or null when an image or video is behind it.
  function background(x, y, base) {
    let color = [0, 0, 0, 0];
    for (const element of document.elementsFromPoint(x, y)) {
      if (element.matches("img,video,canvas,picture,iframe,embed,object")) return null;
      const style = getComputedStyle(element);
      if (style.backgroundImage !== "none") return null;
      color = over(color, parse(style.backgroundColor));
      if (color[3] > 0.99) return color;
    }
    return over(color, base);
  }

  function texts(limit = 300) {
    const base = pageCanvas();
    const result = new Map();
    const range = document.createRange();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node, seen = 0; result.size < limit && seen < 6000 && (node = walker.nextNode()); seen++) {
      const element = node.parentElement;
      if (!node.data.trim() || !element || result.has(element) || element.matches("script,style,noscript,textarea,option")) continue;
      range.selectNodeContents(node);
      const rect = range.getClientRects()[0];
      if (!rect || rect.width < 4 || rect.height < 6) continue;
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (top !== element && !element.contains(top) && !top?.contains(element)) continue;
      if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const style = getComputedStyle(element);
      if (style.backgroundClip === "text") continue;
      const behind = background(x, y, base);
      if (!behind) continue;
      const a = luminance(over(parse(style.webkitTextFillColor || style.color), behind));
      const b = luminance(behind);
      result.set(element, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
    }
    return result;
  }

  function isWhite() {
    const base = pageCanvas();
    let light = 0;
    let known = 0;
    for (let row = 0; row < 5; row++) {
      for (let column = 0; column < 5; column++) {
        const color = background(innerWidth * (column + 0.5) / 5, innerHeight * (row + 0.5) / 5, base);
        if (!color) continue;
        known++;
        if (luminance(color) > 0.75) light++;
      }
    }
    return known >= 5 && light / known >= 0.6;
  }

  return { texts, isWhite };
})();
