/**
 * Şube → online sipariş Firebase projesi.
 * Her şube yalnızca kendi projesine bağlanır; bilinmeyen bir şube asla Havzan'a düşmez.
 */
export const MAKARA_BOSNA_FIREBASE = Object.freeze({
  apiKey: 'AIzaSyAB5ukAtqXgAmzbqmQNPT9PQkFgoN5EE1E',
  authDomain: 'makara-202a7.firebaseapp.com',
  projectId: 'makara-202a7',
  storageBucket: 'makara-202a7.firebasestorage.app',
  messagingSenderId: '441625266986',
  appId: '1:441625266986:web:57c9439945b88840872c53',
  measurementId: 'G-RVZE74G84W',
});

export const BRANCH_ONLINE_FIREBASE = Object.freeze({
  makara: {
    apiKey: 'AIzaSyAucyGoXwmQ5nrQLfk5zL5-73ir7u9vbI8',
    authDomain: 'makaraonline-5464e.firebaseapp.com',
    projectId: 'makaraonline-5464e',
    storageBucket: 'makaraonline-5464e.firebasestorage.app',
    messagingSenderId: '1041589485836',
    appId: '1:1041589485836:web:06119973a19da0a14f0929',
    measurementId: 'G-MKPPB635ZZ',
  },
  makarasur: {
    apiKey: 'AIzaSyDnVpG-Hl7n2a1esMO4rZhq9JfqpKd3VUo',
    authDomain: 'makarasurici.firebaseapp.com',
    projectId: 'makarasurici',
    storageBucket: 'makarasurici.firebasestorage.app',
    messagingSenderId: '237735301273',
    appId: '1:237735301273:web:bf62c8f145434df0292808',
    measurementId: 'G-WXWWQT92L6',
  },
  sultansomati: {
    apiKey: 'AIzaSyB_sSvCgbWC4HYKufueqfoDmbBS4SHlUnA',
    authDomain: 'sultansomati-5a3e9.firebaseapp.com',
    projectId: 'sultansomati-5a3e9',
    storageBucket: 'sultansomati-5a3e9.firebasestorage.app',
    messagingSenderId: '166037373406',
    appId: '1:166037373406:web:ed1c3724085446ae0d1d4f',
    measurementId: 'G-SV23DHVNDG',
  },
  bosna: MAKARA_BOSNA_FIREBASE,
});

/** Şubenin online projesi; tanınmayan şubede null (Havzan'a asla düşmez). */
export function getOnlineFirebaseConfig(branchKey) {
  const key = String(branchKey || 'makara').trim().toLowerCase();
  return BRANCH_ONLINE_FIREBASE[key] || null;
}

/** Firebase app adı şubeye özel: şube değişince eski projenin app'i yeniden kullanılmaz. */
export function onlineAppName(base, branchKey) {
  const key = String(branchKey || 'makara').trim().toLowerCase();
  return key === 'makara' ? base : `${base}_${key}`;
}
