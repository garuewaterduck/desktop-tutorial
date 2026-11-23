/* ใส่ config ของโปรเจกต์ Firebase เดียวกับเว็บ why8-game (ต้องมี databaseURL ของ Realtime Database)
   ถ้าเว็บโหลด firebase compat SDK และ initializeApp ไว้แล้ว ใส่ config เดิมซ้ำได้เลย เกมจะใช้ app เดิม
   ถ้าเว้นเป็น null = โหมดทดลอง เล่นได้หลายแท็บในเครื่องเดียว */
window.SHARK_FIREBASE_CONFIG = null;
// window.SHARK_FIREBASE_CONFIG = {
//   apiKey: '...',
//   authDomain: 'why8-game.firebaseapp.com',
//   databaseURL: 'https://why8-game-default-rtdb.asia-southeast1.firebasedatabase.app',
//   projectId: 'why8-game',
//   appId: '...',
// };
