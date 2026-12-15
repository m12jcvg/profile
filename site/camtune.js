// ?cam: sliders for the camera angle, to try views live. "Copy" puts the numbers on the
// clipboard so they can be pasted into VIEW in stage.js.
const SLIDERS = [
  ['pitch', 'Tilt', 25, 89, 1, '°'],
  ['yaw', 'Turn', -45, 45, 1, '°'],
  ['fov', 'Lens', 10, 70, 1, '°'],
  ['scale', 'Distance', 0.5, 2, 0.05, '×'],
];

export function mountCameraTuner({ view, setView }) {
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:20;display:flex;gap:14px;align-items:center;padding:10px 14px;border-radius:14px;background:#fffffff0;box-shadow:0 4px 18px #0002;font:500 13px "Space Grotesk",sans-serif;color:#222';
  for (const [key, label, min, max, step, unit] of SLIDERS) {
    const wrap = document.createElement('label');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:2px;min-width:110px';
    const text = document.createElement('span');
    const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value: view[key] });
    const show = () => (text.textContent = `${label} ${view[key]}${unit}`);
    input.addEventListener('input', () => {
      setView({ [key]: +input.value });
      show();
    });
    show();
    wrap.append(text, input);
    panel.append(wrap);
  }
  const copy = Object.assign(document.createElement('button'), { textContent: 'Copy' });
  copy.style.cssText = 'font:inherit;padding:6px 12px;border-radius:999px;border:1px solid #0003;background:#fff;cursor:pointer';
  copy.addEventListener('click', async () => {
    const { pitch, yaw, fov, scale } = view;
    await navigator.clipboard?.writeText(JSON.stringify({ pitch, yaw, fov, scale }));
    copy.textContent = 'Copied';
    setTimeout(() => (copy.textContent = 'Copy'), 1200);
  });
  panel.append(copy);
  document.body.append(panel);
}
