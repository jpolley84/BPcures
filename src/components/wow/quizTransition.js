// View Transitions for the quiz screen swap (presentation only).
// runQuizTransition(commit, { pickKey, target }) calls commit() inside
// document.startViewTransition when the browser supports it and the visitor
// has not asked for reduced motion; otherwise it just calls commit() (the
// instant swap the quiz always had). The state changes live in `commit`, so
// scoring and tracking are the caller's, untouched.
//
// The chosen answer button (data-opt=pickKey) gets a shared name before the
// snapshot; after React commits, `target()` returns the element it should
// morph into (the newly filled progress segment, or the gate icon).
import { flushSync } from 'react-dom';

const PICK = 'quiz-pick';

function canAnimate() {
  try {
    if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function') return false;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function runQuizTransition(commit, { pickKey, target } = {}) {
  if (!canAnimate()) {
    commit();
    return;
  }
  let from = null;
  let to = null;
  const clear = () => {
    if (from) from.style.viewTransitionName = '';
    if (to) to.style.viewTransitionName = '';
  };
  try {
    if (pickKey) {
      from = document.querySelector(`[data-opt="${pickKey}"]`);
      if (from) from.style.viewTransitionName = PICK;
    }
    const vt = document.startViewTransition(() => {
      flushSync(commit);
      if (from) from.style.viewTransitionName = '';
      to = target ? target() : null;
      if (to) to.style.viewTransitionName = PICK;
    });
    vt.finished.then(clear, clear);
  } catch {
    clear();
    commit();
  }
}
