// 3D space: lines float along a gentle, never-repeating path: each one a little deeper, swung left or
// right, a little lower, and turned to face its own way. The camera glides and turns to each in turn.
LyricsEffects.register({
  id: 'space', kind: 'style', name: '3D space',
  tip: 'lines float along a path in depth and the camera glides to each one.',
  // `key`: these settings already have a name and a default in config.js
  params: {
    depth: { key: 'spaceDepth', label: 'Depth between lines', type: 'range', min: 0, max: 200, step: 1, suffix: 'vh',
      tip: 'How far apart the lines are going into the screen. More depth means a longer camera flight between slides.' },
    spread: { key: 'spaceSpread', label: 'Side-to-side swing', type: 'range', min: 0, max: 60, step: 0.5, suffix: 'vw',
      tip: 'How far lines wander left and right along the path.' },
    rise: { key: 'spaceRise', label: 'Drop per line', type: 'range', min: -40, max: 40, step: 0.5, suffix: 'vh',
      tip: 'How much lower each line sits than the one before. Negative makes the path climb.' },
    turn: { key: 'spaceTurn', label: 'Turn', type: 'range', min: 0, max: 60, step: 0.5, suffix: '°',
      tip: 'How much each line is turned to face a different way. The camera turns to face each line as it arrives.' },
    roll: { key: 'spaceRoll', label: 'Tilt', type: 'range', min: 0, max: 30, step: 0.5, suffix: '°',
      tip: 'How much lines lean. A little adds movement; a lot feels like a roller coaster.' },
  },
  place(i, { params, vh, vw }) {
    const n = (k) => Math.sin(k * 12.9898 + 4.1414) * 0.5 + Math.sin(k * 3.7 + 1.3) * 0.5;   // smooth-ish -1..1
    return {
      x: vw(params.spread) * n(i),
      y: vh(params.rise) * i + vh(params.spread) * 0.25 * n(i + 50),
      z: -vh(params.depth) * i,
      turn: params.turn * n(i + 100),
      tilt: params.turn * 0.3 * n(i + 150),
      roll: params.roll * n(i + 200),
    };
  },
});
