// A Joel photo from /img/joel (800x1000 webp). Lazy-loaded, fixed width/height so the
// page does not shift. Pass an honest alt; never describe it as a real event or real clients.
export default function JoelPhoto({ file, alt, caption, maxWidth = 380, align = 'center', style }) {
  const margin = align === 'left' ? '2rem 0 0' : '2rem auto 0';
  return (
    <figure style={{ margin, maxWidth, ...style }}>
      <img
        src={`/img/joel/${file}.webp`}
        alt={alt}
        width="800"
        height="1000"
        loading="lazy"
        decoding="async"
        style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 10, boxShadow: '0 14px 34px rgba(20,30,40,0.18)' }}
      />
      {caption ? (
        <figcaption style={{ fontSize: 12, opacity: 0.7, textAlign: 'center', marginTop: 10, letterSpacing: '0.04em' }}>{caption}</figcaption>
      ) : null}
    </figure>
  );
}
