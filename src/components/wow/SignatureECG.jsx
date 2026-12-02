// Brand signature: a scroll-linked gold ECG trace on the top edge of every page.
// It loads the same files the static challenge page uses (public/challenge-b/wow/),
// so both sites share one heartbeat. Queued for idle time, off the LCP path.
// Decorative only: aria-hidden, no text, pointer-events none.
function loadSignature() {
  if (typeof window === 'undefined' || window.__bpqSigQueued) return
  window.__bpqSigQueued = true
  const go = () => {
    const s = document.createElement('script')
    s.src = '/challenge-b/wow/signature.js'
    s.defer = true
    document.body.appendChild(s)
  }
  if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 2500 })
  else setTimeout(go, 1200)
}

loadSignature()

export default loadSignature
