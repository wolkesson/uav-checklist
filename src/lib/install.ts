/**
 * iOS has no install prompt: a web app is added from the Share menu ("Add to Home Screen").
 * The header shows a button with those steps on iOS / iPadOS when the app is not yet installed.
 */
export interface Device { userAgent: string; platform?: string; maxTouchPoints?: number }

/** iPhone, iPod or iPad, including iPadOS, which reports itself as a Mac with a touch screen. */
export function isIos(d: Device): boolean {
  return /iPhone|iPad|iPod/.test(d.userAgent) || (d.platform === 'MacIntel' && (d.maxTouchPoints ?? 0) > 1)
}

/** Running from the home screen (installed), not in a browser tab. */
export function isStandalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
    || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches)
}

export const canAddToHomeScreen = () => typeof navigator !== 'undefined' && isIos(navigator) && !isStandalone()
