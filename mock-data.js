// Sample songs for mock mode (original lyrics written for testing).
// Shaped exactly like ProPresenter's GET /v1/presentation/{uuid} response.
// `script` is the sequence of flat slide indexes an operator might click,
// including a title slide, a backward jump to an earlier chorus, and a blank.
(function () {
  const s = (text, extra) => Object.assign({ enabled: true, notes: '', text, label: '', color: null }, extra);
  const songs = [
    {
      presentation: {
        id: { uuid: 'MOCK-0001', name: 'Morning Light', index: 0 },
        has_timeline: false,
        destination: 'presentation',
        presentation_path: '',
        groups: [
          { name: 'Title', color: null, slides: [s('Morning Light\nWords and music: Sample Writer')] },
          { name: 'Verse 1', color: null, slides: [
            s('Before the sun breaks over the hills\nYour mercy is already here'),
            s('In the quiet I can hear You calling\nEvery shadow starts to clear'),
          ] },
          { name: 'Chorus', color: null, slides: [
            s('You are the morning light\nRising over me'),
            s('Shining through the longest night\nYou set my spirit free'),
          ] },
          { name: 'Verse 2', color: null, slides: [
            s('When my strength is running empty\nYou’re the well that won’t run dry'),
            s('Every word that You have spoken\nHolds me steady, holds me high'),
          ] },
          { name: 'Chorus', color: null, slides: [
            s('You are the morning light\nRising over me'),
            s('Shining through the longest night\nYou set my spirit free'),
          ] },
          { name: 'Bridge', color: null, slides: [
            s('Let the whole earth sing\nLet the heavens ring'),
            s('Every heart awake\nFor the King of kings'),
          ] },
          { name: 'Blank', color: null, slides: [s('')] },
        ],
      },
      // 0 title, 1-2 V1, 3-4 Ch, 5-6 V2, 7-8 Ch, 9-10 Bridge, back to 3-4 (first chorus), 11 blank
      script: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 9, 10, 3, 4, 11],
    },
    {
      presentation: {
        id: { uuid: 'MOCK-0002', name: 'Steady Ground', index: 1 },
        has_timeline: false,
        destination: 'presentation',
        presentation_path: '',
        groups: [
          // a per-song look: this song switches to the tunnel style (see "Per-song looks" in the README)
          { name: 'Title', color: null, slides: [s('Steady Ground', { notes: 'look: tunnel' })] },
          { name: 'Verse 1', color: null, slides: [
            s('On steady ground I’ll make my stand\nHeld within Your faithful hand'),
            s('Though the storms may come and go\nYou are near, this much I know'),
          ] },
          { name: 'Chorus', color: null, slides: [
            s('Hallelujah, You remain\nThrough the fire and the rain'),
            s('Hallelujah, I will say\nYou are faithful all the way'),
          ] },
          { name: 'Verse 2', color: null, slides: [
            s('When the night is long and cold\nYou’re the hope my heart can hold'),
            s('Every valley, every mile\nYou go with me all the while'),
            s('(instrumental)', { enabled: false }),
          ] },
          { name: 'Chorus', color: null, slides: [
            s('Hallelujah, You remain\nThrough the fire and the rain'),
            s('Hallelujah, I will say\nYou are faithful all the way'),
          ] },
          { name: 'Blank', color: null, slides: [s('')] },
        ],
      },
      // includes a jump straight back to Verse 1 and a repeated final chorus
      script: [0, 1, 2, 3, 4, 5, 6, 8, 9, 1, 2, 8, 9, 10],
    },
  ];
  globalThis.LYRICS_MOCK_SONGS = songs;
})();
