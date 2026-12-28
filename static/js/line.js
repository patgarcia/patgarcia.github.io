// Take hold of a line anywhere in its block. Near the circle it is picked up where it is; further away it comes to you.
// Once held, the hand can wander off in any direction without letting go. The keyboard keeps working as on any slider.
document.querySelectorAll('.lines label').forEach((block) => {
  const input = block.querySelector('input'), CIRCLE = 22, NEAR = 34;
  const min = +input.min, span = +input.max - min, step = +input.step || 1;
  let grip = null;
  const run = () => { const r = input.getBoundingClientRect(); return { from: r.left + CIRCLE / 2, long: r.width - CIRCLE }; };
  const move = (x) => {
    const { from, long } = run(), k = Math.min(1, Math.max(0, (x - grip - from) / long));
    const before = input.value;
    input.value = min + Math.round((k * span) / step) * step;
    if (input.value !== before) input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  block.addEventListener('pointerdown', (e) => {
    if (e.button || grip !== null) return;
    e.preventDefault();
    const { from, long } = run(), off = e.clientX - (from + ((+input.value - min) / span) * long);
    grip = Math.abs(off) < NEAR ? off : 0;
    block.setPointerCapture(e.pointerId);
    block.classList.add('held');
    input.form.classList.add('byhand');
    input.focus({ preventScroll: true });
    move(e.clientX);
  });
  block.addEventListener('pointermove', (e) => { if (grip !== null) move(e.clientX); });
  const drop = () => { if (grip === null) return; grip = null; block.classList.remove('held'); input.dispatchEvent(new Event('change', { bubbles: true })); };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => block.addEventListener(t, drop));
  block.addEventListener('click', (e) => e.preventDefault());
});
// the outline is for keyboards
addEventListener('keydown', (e) => /^(Tab|Arrow|Home|End|Page)/.test(e.key) && document.querySelector('.lines').classList.remove('byhand'));
