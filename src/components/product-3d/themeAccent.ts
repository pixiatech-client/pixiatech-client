/**
 * Reads the active CSS `--accent` token from `:root` so Three.js materials
 * and canvas/WebGL colors can follow the CMS Theme Manager at runtime.
 */
export function getAccentHex(fallback = '#F59E0B'): string {
  if (typeof document === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  return val || fallback;
}
