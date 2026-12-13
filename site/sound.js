// Tiny synthesized sounds (no audio files). They only ever play after the visitor
// does something, and one mute setting is shared by every page.
let audio;
let muted = false;
try {
  muted = localStorage.getItem('cv-muted') === '1';
} catch {
  // storage blocked: default to sound on
}

// notes: [frequency Hz, start offset s, length s]
export function play(notes, type = 'square', volume = 0.08) {
  if (muted) return;
  try {
    audio ??= new AudioContext();
    const t = audio.currentTime;
    for (const [f, d, len = 0.11] of notes) {
      const o = audio.createOscillator();
      const v = audio.createGain();
      o.type = type;
      o.frequency.value = f;
      v.gain.setValueAtTime(0.0001, t + d);
      v.gain.exponentialRampToValueAtTime(volume, t + d + 0.01);
      v.gain.exponentialRampToValueAtTime(0.0001, t + d + len);
      o.connect(v).connect(audio.destination);
      o.start(t + d);
      o.stop(t + d + len + 0.01);
    }
  } catch {
    // no audio available: everything else still works
  }
}

export const honk = () => play([[440, 0], [554, 0.12]]);
export const blip = () => play([[660, 0, 0.09], [990, 0.07, 0.09]], 'triangle', 0.07);

export function bindMuteButton(btn) {
  const show = () => {
    btn.textContent = muted ? '🔇' : '🔊';
    btn.setAttribute('aria-label', muted ? 'Unmute sounds' : 'Mute sounds');
  };
  show();
  btn.addEventListener('click', () => {
    muted = !muted;
    show();
    try {
      localStorage.setItem('cv-muted', muted ? '1' : '0');
    } catch {
      // not remembered: fine
    }
  });
}
