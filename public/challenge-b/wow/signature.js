/* Brand signature: scroll-linked ECG trace. Decorative, no text. */
(function () {
  var w = window, d = document, root = d.documentElement;
  if (w.__bpqSig) return;
  w.__bpqSig = 1;
  var N = 'http://www.w3.org/2000/svg', H = 12, B = 5;
  if (!d.getElementById('bpq-sig-css')) {
    var l = d.createElement('link');
    l.rel = 'stylesheet'; l.id = 'bpq-sig-css';
    l.href = '/challenge-b/wow/signature.css';
    d.head.appendChild(l);
  }
  var box = d.createElement('div');
  box.id = 'bpq-sig';
  box.setAttribute('aria-hidden', 'true');
  function mk(c) {
    var s = d.createElementNS(N, 'svg'), p = d.createElementNS(N, 'path');
    s.setAttribute('class', c);
    s.setAttribute('focusable', 'false');
    p.setAttribute('pathLength', '1');
    s.appendChild(p); box.appendChild(s);
    return [s, p];
  }
  var t = mk('bs-t'), g = mk('bs-p'), h = d.createElement('i');
  h.className = 'bs-h'; box.appendChild(h);
  function beat(x) {
    return 'H' + x + 'q3-2.5 7 0h3l2 1.6 3.5-5.6 3.5 8.6 2.5-4.6h3q3.5-2.5 7 0';
  }
  function build() {
    var W = root.clientWidth, r = root.scrollHeight - w.innerHeight, k = 18, x = [k], q, i, v, D;
    if (r > 0) {
      q = d.querySelectorAll('section');
      for (i = 0; i < q.length && x.length < 24; i++) {
        v = (q[i].getBoundingClientRect().top + w.scrollY) / r * W;
        if (v > k + 60 && v < W - 50) { x.push(v); k = v; }
      }
    }
    D = 'M0 ' + B;
    x.forEach(function (n) { D += beat(n.toFixed(1)); });
    D += 'H' + W;
    [t, g].forEach(function (a) {
      a[0].setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      a[1].setAttribute('d', D);
    });
  }
  var raf = 0;
  function soon() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; build(); }); }
  d.body.appendChild(box);
  build();
  if (w.ResizeObserver) new ResizeObserver(soon).observe(root);
  else w.addEventListener('resize', soon);
  w.addEventListener('load', soon);
})();
