// Simple navbar interactions: hamburger toggle and active link highlight
document.addEventListener('DOMContentLoaded', () => {
  // hamburger toggles mobile nav
  document.querySelectorAll('.nav-hamburger').forEach(btn => {
    btn.addEventListener('click', () => {
      document.body.classList.toggle('nav-open');
      const center = document.querySelector('.nav-center');
      if (center) center.classList.toggle('open');
      btn.classList.toggle('open');
    });
  });

  // Inject username if available
  const userInfo = document.getElementById('user-info');
  if (userInfo && window.localStorage) {
    const name = localStorage.getItem('userName') || localStorage.getItem('user') || '';
    userInfo.textContent = name || 'Invitado';
  }

  // make 'Reservas' active by default
  document.querySelectorAll('.nav a').forEach(el => {
    el.addEventListener('click', (e) => {
      document.querySelectorAll('.nav a').forEach(n => n.classList.remove('active'));
      el.classList.add('active');
    });
  });

  // Logout handler: try firebase signOut then fallback to redirect
  const logout = document.getElementById('logout-btn');
  if (logout) {
    logout.addEventListener('click', async (e) => {
      try {
        if (window.firebase && firebase.auth) {
          await firebase.auth().signOut();
        }
      } catch (err) {
        // ignore
      }
      // add a small logout animation then redirect
      logout.classList.add('red');
      setTimeout(() => { window.location.href = 'index.html'; }, 280);
    });
  }
});
