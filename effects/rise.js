// Fade in while drifting up into place.
LyricsEffects.register({
  id: 'rise', kind: 'in', name: 'Fade and rise',
  params: {
    height: { label: 'Rise height', type: 'range', min: 0, max: 1.5, step: 0.05, default: 0.35, suffix: 'em',
      tip: 'How far below its place each piece starts, relative to the text size. Text that already shows dimly moves half as far.' },
  },
  motion: ({ params }) => ({
    start: { transform: `translateY(${params.height}em)` },          // text that wasn't on screen starts lower
    // text already waiting dimly sinks a touch first (it lags behind the scroll), then settles
    middle: [{ at: 0.3, progress: 0.3, transform: `translateY(${params.height / 2}em)` }],
  }),
});
