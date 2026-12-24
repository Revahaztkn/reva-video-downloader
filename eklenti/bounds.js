function videoBounds(video) {
  if (video.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) return null;
  const rect = video.getBoundingClientRect();
  if (rect.width < 80 || rect.height < 50) return null;
  let left = Math.max(0, rect.left);
  let right = Math.min(innerWidth, rect.right);
  let top = Math.max(0, rect.top);
  let bottom = Math.min(innerHeight, rect.bottom);
  for (let ancestor = video.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
    const { overflowX, overflowY, display } = getComputedStyle(ancestor);
    if (display === "contents" || overflowX === "visible" && overflowY === "visible") continue;
    const bounds = ancestor.getBoundingClientRect();
    if (overflowX !== "visible") {
      left = Math.max(left, bounds.left);
      right = Math.min(right, bounds.right);
    }
    if (overflowY !== "visible") {
      top = Math.max(top, bounds.top);
      bottom = Math.min(bottom, bounds.bottom);
    }
  }
  return right - left >= 44 && bottom - top >= 44 ? { left, right, top, bottom } : null;
}
