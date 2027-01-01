/** Subscribe to modern and legacy media query notifications. */
export const subscribeMedia = (query: MediaQueryList | undefined, callback: () => void) => {
  if (!query) return () => {};
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", callback);
    return () => query.removeEventListener("change", callback);
  }
  query.addListener?.(callback);
  return () => query.removeListener?.(callback);
};

/** Older webviews still render effects; resize on viewport changes instead. */
export const observeResize = (element: Element, callback: () => void) => {
  if (typeof ResizeObserver === "undefined") {
    window.addEventListener("resize", callback);
    return () => window.removeEventListener("resize", callback);
  }
  const observer = new ResizeObserver(callback);
  observer.observe(element);
  return () => observer.disconnect();
};

/** Stop animation for elements outside the viewport wherever supported. */
export const observeInView = (element: Element, callback: (visible: boolean) => void, threshold = 0.05) => {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const observer = new IntersectionObserver(([entry]) => {
    if (entry) callback(entry.isIntersecting);
  }, { threshold });
  observer.observe(element);
  return () => observer.disconnect();
};
