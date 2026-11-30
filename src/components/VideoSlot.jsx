// VideoSlot: plays `src` when it is set; otherwise shows a clearly labeled
// "video coming soon" placeholder of the same size, so the layout does not
// jump when the real clip is added. 2026-11-30 (Joel): placeholders for the
// welcome video and one clip per quiz question.
import { useState } from 'react';

export default function VideoSlot({ src = '', label = 'Video from Joel', poster = '', aspect = '16 / 9', onPlay }) {
  const [playing, setPlaying] = useState(false);
  const box = {
    width: '100%', aspectRatio: aspect, borderRadius: 8, overflow: 'hidden',
    background: '#eaf1f5', border: '1px solid #dce5eb', position: 'relative',
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    color: '#0b1d35', fontFamily: 'Arial, Helvetica, sans-serif', padding: 16, boxSizing: 'border-box',
  };

  if (src && playing) {
    return <video src={src} controls autoPlay playsInline poster={poster || undefined} style={{ ...box, padding: 0, background: '#0b1d35', display: 'block' }} />;
  }

  return (
    <button
      type="button"
      data-video-slot={src ? 'ready' : 'placeholder'}
      aria-label={src ? `Play: ${label}` : `${label} (video coming soon)`}
      onClick={() => { if (src) { setPlaying(true); onPlay?.(); } }}
      style={{ ...box, cursor: src ? 'pointer' : 'default' }}
    >
      {poster && (
        <img src={poster} alt="" style={{ width: '38%', maxWidth: 190, aspectRatio: '1', borderRadius: '50%', objectFit: 'cover', boxShadow: '0 0 0 8px #ffffffb0' }} />
      )}
      <span style={{ fontSize: 13, fontWeight: 700, marginTop: poster ? 16 : 0 }}>{label}</span>
      {!src && <span style={{ fontSize: 12, color: '#526273', marginTop: 4 }}>Video coming soon</span>}
      <span aria-hidden="true" style={{
        position: 'absolute', right: 16, bottom: 16, width: 50, height: 50, borderRadius: '50%',
        background: '#fff', display: 'grid', placeItems: 'center', boxShadow: '0 3px 15px #0b1d3525', opacity: src ? 1 : 0.55,
      }}>
        <svg width="19" height="19" viewBox="0 0 24 24" style={{ marginLeft: 3 }}><path d="M7 3l15 9L7 21z" fill="#0b1d35" /></svg>
      </span>
    </button>
  );
}
