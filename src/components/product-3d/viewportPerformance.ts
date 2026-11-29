/**
 * Shared performance helpers for 3D WebGL viewports:
 * - Adaptive DPR & Reflector resolution on mobile to cut fill-rate overhead
 * - IntersectionObserver helper to pause rAF loops when scrolled off-screen
 */

export function getOptimalPixelRatio(isSoftwareGl: boolean): number {
  if (isSoftwareGl || typeof window === 'undefined') return 1;
  const maxDpr = window.innerWidth < 768 ? 1.5 : 2;
  return Math.min(window.devicePixelRatio || 1, maxDpr);
}

export function getOptimalReflectorSize(
  isSoftwareGl: boolean,
  softwareSize = 512
): number {
  if (isSoftwareGl || typeof window === 'undefined') return softwareSize;
  return window.innerWidth < 768 ? 512 : 1024;
}

export function observeViewportVisibility(
  element: HTMLElement,
  onVisibilityChange: (visible: boolean) => void
): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    return () => {};
  }
  let lastVisible = true;
  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const visible = entry.isIntersecting;
      if (visible === lastVisible) return;
      lastVisible = visible;
      onVisibilityChange(visible);
    },
    { rootMargin: '200px 0px' }
  );
  observer.observe(element);
  return () => observer.disconnect();
}
