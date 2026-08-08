import { initializeApp } from 'firebase/app';
import { getDatabase, ref, onValue, set as fbSet, update as fbUpdate, push, remove } from 'firebase/database';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

const BOOKINGS_PATH = 'bookings';

// Subscribe to live updates. Calls callback(bookingsArray) whenever data changes.
export function subscribeBookings(callback) {
  const bookingsRef = ref(db, BOOKINGS_PATH);
  const unsubscribe = onValue(
    bookingsRef,
    snapshot => {
      const val = snapshot.val();
      if (!val) {
        callback([]);
        return;
      }
      const arr = Object.entries(val).map(([key, b]) => ({ ...b, id: key }));
      callback(arr);
    },
    error => {
      console.error('Firebase read failed:', error);
      callback(null); // signal error to caller
    }
  );
  return unsubscribe;
}

export async function addBooking(booking) {
  const bookingsRef = ref(db, BOOKINGS_PATH);
  const newRef = push(bookingsRef);
  await fbSet(newRef, booking);
  return newRef.key;
}

export async function updateBooking(id, booking) {
  const bookingRef = ref(db, `${BOOKINGS_PATH}/${id}`);
  await fbUpdate(bookingRef, booking);
}

export async function deleteBookingRemote(id) {
  const bookingRef = ref(db, `${BOOKINGS_PATH}/${id}`);
  await remove(bookingRef);
}
