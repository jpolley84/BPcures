// Brand signature: a scroll-linked gold ECG trace on the top edge of every page.
// It loads the same files the static challenge page uses (public/challenge-b/wow/),
// so both sites share one heartbeat. Queued for idle time, off the LCP path.
// Decorative only: aria-hidden, no text, pointer-events none.
// Round 3: the trace is now a still hairline. The scroll-fill and the moving
// dot read as a loading bar, so both are removed here (not in the shared
// files, which the static challenge page still uses). It stays at low opacity,
// does not draw itself on load, and does not animate.
const QUIET = [
  'html #bpq-sig .bs-p,html #bpq-sig .bs-h{display:none!important;animation:none!important}',
  'html #bpq-sig .bs-t{opacity:.2!important}',
  'html #bpq-sig .bs-t path{animation:none!important;stroke-dasharray:none!important;stroke-dashoffset:0!important;stroke-width:1!important}',
].join('')

function quiet() {
  if (document.getElementById('bpq-sig-quiet')) return
  const st = document.createElement('style')
  st.id = 'bpq-sig-quiet'
  st.textContent = QUIET
  document.head.appendChild(st)
}
function loadSignature() {
  if (typeof window === 'undefined' || window.__bpqSigQueued) return
  window.__bpqSigQueued = true
  const go = () => {
    quiet()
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
