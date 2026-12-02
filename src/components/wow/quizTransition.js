// View Transitions for the quiz screen swap (presentation only).
// runQuizTransition(commit, { pickKey, target }) calls commit() inside
// document.startViewTransition when the browser supports it and the visitor
// has not asked for reduced motion; otherwise it just calls commit() (the
// instant swap the quiz always had). The state changes live in `commit`, so
// scoring and tracking are the caller's, untouched.
//
// The swap is sequential (old card out, then new card in; see
// quizTransition.css). `pickKey` and `target` are accepted for compatibility
// with existing callers but no longer drive a morph: the answer-to-segment
// morph stretched a pill under the progress bar and is gone.
import { flushSync } from 'react-dom';

function canAnimate() {
  try {
    if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function') return false;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function runQuizTransition(commit) {
  if (!canAnimate()) {
    commit();
    return;
  }
  try {
    document.startViewTransition(() => {
      flushSync(commit);
    });
  } catch {
    commit();
  }
}
