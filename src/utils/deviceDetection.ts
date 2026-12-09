export function detectMobileTouchPrimary(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const mobileUa =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const ipadOs =
    navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
  const hasMatchMedia = typeof window.matchMedia === 'function';
  const coarsePrimary =
    hasMatchMedia && window.matchMedia('(pointer: coarse)').matches;
  const anyFine =
    hasMatchMedia && window.matchMedia('(any-pointer: fine)').matches;
  const smallTouchViewport =
    ('ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0) &&
    Math.min(window.innerWidth, window.innerHeight) <= 920 &&
    coarsePrimary;

  return mobileUa || ipadOs || (coarsePrimary && !anyFine) || smallTouchViewport;
}
