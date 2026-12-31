// Each line rises into view from behind an invisible edge at its own foot.
LyricsEffects.register({
  id: 'reveal', kind: 'in', name: 'Line reveal',
  by: 'line',                                     // a mask around single words looks broken
  motion: () => ({
    // The line starts one line-height low, with everything below its place masked. The mask opens as the line
    // rises, so its edge stays put.
    start: { transform: 'translateY(100%)', clipPath: 'inset(-0.5em -0.5em 100% -0.5em)' },
    middle: [{ at: 0.35, progress: 1 }],          // the mask does the work, so reach full brightness early
  }),
});
