// The app's own texts, in French or English (the language of the computer; English otherwise).

const en = {
  openApp: 'Open Worship Lyrics', openLook: 'Lyrics Look…', reload: 'Reload Lyrics Page', openLog: 'Open Log', quit: 'Quit',
  source: 'NDI source: {0}', format: '{0}×{1} at {2} fps', receivers: 'Receivers: {0}   Sending: {1} fps',
  page: 'Page: {0}', ndiMark: 'NDI® is a registered trademark of Vizrt NDI AB',
  nobody: 'nobody is receiving', nReceivers: '{0} receiver(s)', nameUsed: 'name in use by another app',
  nameUsedLong: '"{0}" is in use by another app. Waiting for it to stop…',
  noNdiTitle: 'The NDI runtime is missing',
  noNdi: 'Worship Lyrics sends the lyrics to ProPresenter over NDI. Install NDI Tools (free), then click Try Again.',
  noStart: 'Worship Lyrics could not start. Install it again; if that doesn’t help, send this message to whoever gave you the app.',
  language: 'Language',
  download: 'Download NDI Tools', retry: 'Try Again',
  // control window
  ppTitle: 'ProPresenter', ppOk: 'Connected', ppOkDetail: 'Port {0}', ppNo: 'Not found',
  ppNoAuto: 'Open ProPresenter, then turn on the network in its Network settings.',
  ppNoManual: 'Nothing answers at {0}, port {1}.',
  ndiTitle: 'Video feed (NDI)', ndiLive: 'ProPresenter or another app is receiving', ndiIdle: 'Ready, nobody is receiving yet',
  ndiError: 'Name already in use', ndiErrorDetail: 'Another app is already sending "{0}". The feed starts as soon as it stops.',
  ndiStarting: 'Starting…',
  ndiIdleDetail: 'In ProPresenter, add the NDI input {0} and set its alpha to Straight.',
  connection: 'Connection', auto: 'Find ProPresenter on this computer', manual: 'Use this address',
  host: 'Address', port: 'Port', save: 'Save', badAddress: 'Check the address and the port (1 to 65535).',
  startup: 'Start with Windows', startupNote: 'Opens next to the clock, without this window.',
  look: 'Lyrics look…', closeNote: 'You can close this window: the feed keeps running next to the clock. Use Quit to stop it.',
  closeNoteMac: 'You can close this window: the feed keeps running in the menu bar. Use Quit to stop it.',
};

const fr = {
  openApp: 'Ouvrir Worship Lyrics', openLook: 'Apparence des paroles…', reload: 'Recharger les paroles', openLog: 'Ouvrir le journal', quit: 'Quitter',
  source: 'Source NDI : {0}', format: '{0}×{1} à {2} images/s', receivers: 'Récepteurs : {0}   Envoi : {1} images/s',
  page: 'Page : {0}', ndiMark: 'NDI® est une marque déposée de Vizrt NDI AB',
  nobody: 'personne ne reçoit', nReceivers: '{0} récepteur(s)', nameUsed: 'nom déjà utilisé par une autre application',
  nameUsedLong: '« {0} » est utilisé par une autre application. En attente de son arrêt…',
  noNdiTitle: 'Le composant NDI est absent',
  noNdi: 'Worship Lyrics envoie les paroles à ProPresenter par NDI. Installez NDI Tools (gratuit), puis cliquez sur Réessayer.',
  noStart: 'Worship Lyrics n’a pas pu démarrer. Réinstallez-le ; si cela ne suffit pas, envoyez ce message à la personne qui vous a donné l’application.',
  language: 'Langue',
  download: 'Télécharger NDI Tools', retry: 'Réessayer',
  ppTitle: 'ProPresenter', ppOk: 'Connecté', ppOkDetail: 'Port {0}', ppNo: 'Introuvable',
  ppNoAuto: 'Ouvrez ProPresenter, puis activez le réseau dans ses réglages, section Réseau.',
  ppNoManual: 'Rien ne répond à l’adresse {0}, port {1}.',
  ndiTitle: 'Envoi vidéo (NDI)', ndiLive: 'ProPresenter ou une autre application reçoit les paroles', ndiIdle: 'Prêt, personne ne reçoit encore',
  ndiError: 'Nom déjà utilisé', ndiErrorDetail: 'Une autre application envoie déjà « {0} ». L’envoi démarrera dès qu’elle s’arrêtera.',
  ndiStarting: 'Démarrage…',
  ndiIdleDetail: 'Dans ProPresenter, ajoutez l’entrée NDI {0} et choisissez l’alpha « Droit ».',
  connection: 'Connexion', auto: 'Trouver ProPresenter sur cet ordinateur', manual: 'Utiliser cette adresse',
  host: 'Adresse', port: 'Port', save: 'Enregistrer', badAddress: 'Vérifiez l’adresse et le port (de 1 à 65535).',
  startup: 'Démarrer avec Windows', startupNote: 'S’ouvre près de l’horloge, sans cette fenêtre.',
  look: 'Apparence des paroles…', closeNote: 'Vous pouvez fermer cette fenêtre : l’envoi continue près de l’horloge. Pour l’arrêter, cliquez sur Quitter.',
  closeNoteMac: 'Vous pouvez fermer cette fenêtre : l’envoi continue dans la barre des menus. Pour l’arrêter, cliquez sur Quitter.',
};

const pick = (locale) => (/^fr/i.test(locale || '') ? 'fr' : 'en');
const fill = (text, ...values) => text.replace(/\{(\d)\}/g, (_, i) => values[i]);
module.exports = { pick, fill, en, fr };
