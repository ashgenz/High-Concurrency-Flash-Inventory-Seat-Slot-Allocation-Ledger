// import { initializeApp } from 'firebase/app';
// import { getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth';
// import { getFirestore } from 'firebase/firestore';

// const firebaseConfig = {
//   apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
//   authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
//   projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
//   appId: import.meta.env.VITE_FIREBASE_APP_ID,
// };

// export const firebaseReady = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

// const app = firebaseReady ? initializeApp(firebaseConfig) : null;
// export const auth = app ? getAuth(app) : null;
// export const db = app ? getFirestore(app) : null;

// export function ensureSignedIn() {
//   return new Promise((resolve, reject) => {
//     const unsub = onAuthStateChanged(auth, (user) => {
//       if (user) {
//         unsub();
//         resolve(user.uid);
//       } else {
//         signInAnonymously(auth).catch(reject);
//       }
//     }, reject);
//   });
// }



export const firebaseReady = false;
export const db = null;
export const auth = null;
export async function ensureSignedIn() {
  return null;
}