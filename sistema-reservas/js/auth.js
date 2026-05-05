// auth.js - manejo de login y registro

// Toggle para mostrar/ocultar contraseña
const togglePasswordBtn = document.getElementById('toggle-password-btn');
const passwordInput = document.getElementById('login-password');

if (togglePasswordBtn && passwordInput) {
  togglePasswordBtn.addEventListener('click', (e) => {
    e.preventDefault();
    const isPassword = passwordInput.type === 'password';
    passwordInput.type = isPassword ? 'text' : 'password';
    togglePasswordBtn.textContent = isPassword ? '🙈' : '👁️';
  });
}

const loginForm = document.getElementById('login-form');

if (loginForm) {
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    try {
      const userCredential = await auth.signInWithEmailAndPassword(email, password);
      const user = userCredential.user;
      console.log('Signed in:', user.uid);
      const doc = await db.collection('usuarios').doc(user.uid).get();
      if (!doc.exists) {
        alert('Perfil no encontrado. Contacte al administrador.');
        await auth.signOut();
        return;
      }
      const data = doc.data() || {};
      // Compatibilidad: algunos documentos usan `role`, otros `roles` (array o string)
      let role = data.role;
      if (!role && data.roles) {
        if (Array.isArray(data.roles)) role = data.roles[0];
        else role = data.roles;
      }
      role = role || 'estudiante';
      console.log('Login OK:', { uid: user.uid, role, userDoc: data });
      if (role === 'admin' || role === 'administrador') window.location.href = 'admin.html';
      else if (role === 'docente') window.location.href = 'docente.html';
      else window.location.href = 'estudiante.html';
    } catch (err) {
      console.error('Login error:', err);
      alert(err.message);
    }
  });
}
// Registro eliminado: la aplicación usa solo autenticación de usuarios ya existentes.

// Mantener sesión y botón de logout si existe en las páginas de rol
const logoutBtn = document.getElementById('logout-btn');
if (logoutBtn) {
  logoutBtn.addEventListener('click', async () => {
    await auth.signOut();
    window.location.href = 'index.html';
  });
}
