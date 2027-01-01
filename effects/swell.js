// Example effect: each piece grows a little as it lights up, then settles to its normal size.
LyricsEffects.register({
  id: 'swell', kind: 'in', name: 'Swell',
  params: {
    size: { label: 'Swell size', type: 'range', min: 1, max: 1.6, step: 0.01, default: 1.12, suffix: '×',
      tip: 'How large each piece gets at its peak. 1 is no change.' },
    anchor: { label: 'Grow from', type: 'select', options: [['middle', 'Middle'], ['base', 'Bottom']], default: 'middle',
      tip: 'Grow in every direction, or upward from the bottom of the letters.' },
  },
  motion: ({ params }) => {
    const lift = params.anchor === 'base' ? ` translateY(${-(params.size - 1) * 0.4}em)` : '';
    return {
      start: { transform: 'scale(0.9)' },
      middle: [{ at: 0.4, progress: 0.8, transform: `scale(${params.size})${lift}` }],
    };
  },
});
