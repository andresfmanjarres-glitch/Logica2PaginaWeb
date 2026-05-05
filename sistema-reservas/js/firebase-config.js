// Configuración de Firebase para el proyecto (compat mode, cargado desde CDN)
// Copia proporcionada por el usuario (desde la consola de Firebase)
const firebaseConfig = {
  apiKey: "AIzaSyDqe2n5SSbwcJ2YkVVVroC9XjScVI2ynZ4",
  authDomain: "logica2-final.firebaseapp.com",
  projectId: "logica2-final",
  storageBucket: "logica2-final.appspot.com",
  messagingSenderId: "119730956058",
  appId: "1:119730956058:web:2cd6d1ed92814e81cf2ea3",
  measurementId: "G-M79GBX3KCE"
};

// Inicializar la app solo si no existe (evita errores en recargas / HMR)
if (!firebase.apps || !firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
  // Si estás usando analytics y lo agregas al HTML, inicialízalo aquí sin bloquear
  try { if (firebase.analytics) firebase.analytics(); } catch (e) { /* no analytics */ }
}

// Referencias (compat) para usar en los demás scripts existentes
const auth = firebase.auth();
const db = firebase.firestore();
let functions = null;
try { functions = firebase.functions(); } catch (e) { functions = null; }

// Storage opcional (si añades el SDK de storage-compat en el HTML)
let storage = null;
try { if (firebase.storage) storage = firebase.storage(); } catch (e) { storage = null; }

// Hacer accesible la config y los objetos en `window` para uso en scripts y debugging
window.firebaseConfig = firebaseConfig;
window.auth = auth;
window.db = db;
window.functions = functions;
window.storage = storage;

// Escuchar cambios de autenticación y poblar el header con el nombre del usuario
if (auth && typeof auth.onAuthStateChanged === 'function') {
  auth.onAuthStateChanged(async (user) => {
    const setName = (name) => {
      const el = document.getElementById('user-info');
      const elAdmin = document.getElementById('admin-user');
      if (el) el.textContent = name;
      if (elAdmin) elAdmin.textContent = name;
    };

    if (user) {
      try {
        const doc = await db.collection('usuarios').doc(user.uid).get();
        const data = doc && doc.exists ? doc.data() : null;
        const nombre = (data && (data.nombre || data.name)) || user.displayName || user.email;
        setName(nombre);
        window.currentUser = { uid: user.uid, email: user.email, profile: data };
      } catch (err) {
        console.error('Error leyendo perfil de usuario:', err);
        // Fallback: mostrar correo si falla la lectura
        setName(user.email || '');
      }
    } else {
      setName('');
      window.currentUser = null;
    }
  });
}
