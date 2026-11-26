/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Phase 01 Unified Motion System
 * GPU-only transforms/opacity, interruptible springs, reduced-motion safe.
 */

export const MOTION_EASE = {
  expoOut: [0.16, 1, 0.3, 1] as const,
  gentle: [0.22, 1, 0.36, 1] as const,
};

export const MOTION_SPRINGS = {
  tactile: { type: 'spring' as const, stiffness: 420, damping: 32, mass: 0.8 },
  sheet: { type: 'spring' as const, stiffness: 360, damping: 34, mass: 0.9 },
  navIndicator: { type: 'spring' as const, stiffness: 460, damping: 36 },
};

export const PAGE_TRANSITION = {
  initial: { opacity: 0, y: 10 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: MOTION_EASE.expoOut },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.14, ease: MOTION_EASE.expoOut },
  },
};

export const STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.035,
      delayChildren: 0.02,
    },
  },
};

export const STAGGER_ITEM = {
  hidden: { opacity: 0, y: 8 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: MOTION_EASE.expoOut },
  },
};

/**
 * Trigger light tactile haptic feedback on supported mobile devices.
 */
export function triggerHaptic(pattern: 'light' | 'medium' | 'success' = 'light'): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (pattern === 'light') navigator.vibrate(10);
    else if (pattern === 'medium') navigator.vibrate(20);
    else navigator.vibrate([12, 24, 16]);
  } catch {
    // Gracefully ignore when blocked by browser permissions
  }
}

/**
 * Use CSS View Transitions API when supported & motion is not reduced.
 */
export function runViewTransition(updateFn: () => void, reducedMotion = false): void {
  if (
    !reducedMotion &&
    typeof document !== 'undefined' &&
    'startViewTransition' in document &&
    typeof (document as Document & { startViewTransition?: (cb: () => void) => void }).startViewTransition === 'function'
  ) {
    (document as Document & { startViewTransition: (cb: () => void) => void }).startViewTransition(updateFn);
  } else {
    updateFn();
  }
}
