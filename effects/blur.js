// Fade out through a soft blur.
LyricsEffects.register({
  id: 'blur', kind: 'out', name: 'Fade and blur',
  params: {
    amount: { label: 'Blur amount', type: 'range', min: 0, max: 0.5, step: 0.01, default: 0.12, suffix: 'em',
      tip: 'How soft the words get as they leave, relative to the text size. High values are heavier to draw.' },
  },
  motion: ({ params, vanishes }) => vanishes
    ? { end: { filter: `blur(${params.amount}em)` } }
    : { middle: [{ at: 0.5, filter: `blur(${params.amount * 0.6}em)` }] },   // stays on screen: soften, then clear again
});
