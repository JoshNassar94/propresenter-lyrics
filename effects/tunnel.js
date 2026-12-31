// Zoom tunnel: each line further down the same axis; the camera flies forward through them.
LyricsEffects.register({
  id: 'tunnel', kind: 'style', name: 'Zoom tunnel',
  tip: 'each line flies in from the distance and the camera flies forward through them.',
  // `key`: these settings already have a name and a default in config.js
  params: {
    depth: { key: 'tunnelDepth', label: 'Distance between lines', type: 'range', min: 20, max: 600, step: 1, suffix: 'vh',
      tip: 'How far the camera flies per slide. More distance means the next line starts smaller and the fly-through is faster.' },
    drop: { key: 'tunnelDrop', label: 'Drop per line', type: 'range', min: -60, max: 60, step: 0.5, suffix: 'vh',
      tip: 'Each line sits this much lower, so the next one shows below the current one. 0 puts them all dead center.' },
    twist: { key: 'tunnelTwist', label: 'Twist', type: 'range', min: -45, max: 45, step: 0.5, suffix: '°',
      tip: 'Each line is turned this much around the tunnel, so the flight spirals.' },
  },
  place: (i, { params, vh }) => ({ y: vh(params.drop) * i, z: -vh(params.depth) * i, roll: params.twist * i }),
  // the line just sung is always gone by the time the camera reaches the next one
  fadeWithin: ({ params, vh }) => vh(params.depth) * 0.5,
});
