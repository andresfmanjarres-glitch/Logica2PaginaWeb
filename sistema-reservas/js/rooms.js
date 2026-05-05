// rooms.js - carga salas y reserva básica

function formatDate(ts) {
  if (!ts) return '';
  if (ts.toDate) return ts.toDate().toLocaleString();
  return new Date(ts).toLocaleString();
}

// Render salas in an element with id rooms-container
let roomsCache = [];

async function loadRooms() {
  const container = document.getElementById('rooms-container');
  if (!container) return;
  // quitar placeholder de párrafo para evitar mostrar una "p" al inicio
  container.innerHTML = '';
  const snap = await db.collection('detallesSala').get();
  roomsCache = [];
  snap.forEach(doc => {
    roomsCache.push({ id: doc.id, ...(doc.data() || {}) });
  });
  // Mostrar todas las salas en la vista pública (las pendientes se muestran pero no se pueden reservar)
  renderRooms(roomsCache);
  // Carrusel: mostrar solo salas activas y destacadas
  renderCarousel(roomsCache.filter(r => (r.activo || r.active) && (r.destacado || r.featured)).slice(0, 8));
}

function renderRooms(list) {
  const container = document.getElementById('rooms-container');
  if (!container) return;
  container.innerHTML = '';
  if (!list.length) { container.innerHTML = '<p>No hay salas que coincidan.</p>'; return; }
  list.forEach(r => {
    const card = document.createElement('div');
    card.className = 'room-card fade-in';
    const imgSrc = r.imagenUrl || r.image || 'https://source.unsplash.com/400x300/?classroom';
    const title = r.nombre || r.name || '';
    const capacidad = r.capacidad || r.capacity || 'N/A';
    const descripcion = r.descripcion || r.description || '';
    const isActive = !!(r.activo || r.active);
    const estado = (r.estado || '').toLowerCase();
    const statusLabel = estado === 'ocupado' ? 'Ocupado' : (isActive ? 'Disponible' : 'Pendiente');
    const statusClass = estado === 'ocupado' ? 'occupied' : (isActive ? 'available' : 'pending');
    const canReserve = isActive && (estado === '' || estado === 'disponible');
    card.innerHTML = `
      <img class="room-thumb" src="${imgSrc}" alt="${title}">
      <h3 class="room-title">${title}</h3>
      <div class="card-meta-row"><span class="type-label">${r.tipoSala || ''}</span><span class="room-badge ${statusClass}">${statusLabel}</span></div>
      <p class="room-meta">Capacidad: ${capacidad}</p>
      <p class="room-desc">${descripcion}</p>
      <div class="card-actions">
        <button class="btn reserve" ${canReserve ? '' : 'disabled'}>${canReserve ? 'Reservar' : 'No disponible'}</button>
      </div>
    `;
    const img = card.querySelector('.room-thumb');
    const titleEl = card.querySelector('.room-title');
    const detailUrl = `sala.html?id=${encodeURIComponent(r.id)}`;
    img.addEventListener('click', () => window.open(detailUrl, '_blank'));
    titleEl.addEventListener('click', () => window.open(detailUrl, '_blank'));
    const btn = card.querySelector('.reserve');
    if (btn && !btn.disabled) btn.addEventListener('click', () => openReserveDialog(r.id, (r.nombre || r.name)));
    container.appendChild(card);
  });
}

function filterRooms({ query = '', tag = 'Todo' } = {}) {
  const q = (query || '').toLowerCase().trim();
  const filtered = roomsCache.filter(r => {
    // Si el tag es 'Todo', no filtrar por sede
    if (tag && tag !== 'Todo') {
      // Validar que la sala sea de la sede seleccionada
      const sedeMatch = r.ubicacionSede === tag || r.sede === tag || (r.etiqueta && r.etiqueta === tag);
      if (!sedeMatch) return false;
    }
    // Filtrar por búsqueda de texto
    if (!q) return true;
    return (r.nombre && r.nombre.toLowerCase().includes(q)) || 
           (r.name && r.name.toLowerCase().includes(q)) || 
           (r.descripcion && r.descripcion.toLowerCase().includes(q)) || 
           (r.description && r.description.toLowerCase().includes(q)) ||
           (r.tipoSala && r.tipoSala.toLowerCase().includes(q));
  });
  renderRooms(filtered);
}

function renderCarousel(list) {
  const track = document.getElementById('carousel-track');
  if (!track) return;
  track.innerHTML = '';
  list.forEach(r => {
    const slide = document.createElement('div');
    slide.className = 'carousel-item';
    const imgSrc = r.imagenUrl || r.image || 'https://source.unsplash.com/300x200/?classroom';
    const title = r.nombre || r.name || '';
    const isActive = !!(r.activo || r.active);
    const estado = (r.estado || '').toLowerCase();
    const statusLabel = estado === 'ocupado' ? 'Ocupado' : (isActive ? 'Disponible' : 'Pendiente');
    const statusClass = estado === 'ocupado' ? 'occupied' : (isActive ? 'available' : 'pending');
    slide.innerHTML = `
      <div class="room-badge ${statusClass}">${statusLabel}</div>
      <img src="${imgSrc}" alt="${title}">
      <div class="carousel-caption">${title}</div>
    `;
    slide.addEventListener('click', () => window.open(`sala.html?id=${encodeURIComponent(r.id)}`, '_blank'));
    track.appendChild(slide);
  });
}

document.addEventListener('click', (ev) => {
  if (ev.target && ev.target.id === 'carousel-prev') {
    const track = document.getElementById('carousel-track'); if (track) track.scrollBy({ left: -300, behavior: 'smooth' });
  } else if (ev.target && ev.target.id === 'carousel-next') {
    const track = document.getElementById('carousel-track'); if (track) track.scrollBy({ left: 300, behavior: 'smooth' });
  }
});

function openReserveDialog(roomId, roomName, presetStart, presetEnd) {
  // Detectar rol del usuario para mostrar diferentes opciones
  auth.onAuthStateChanged(async (user) => {
    if (!user) { alert('Debes iniciar sesión para reservar'); return; }
    const userDoc = await db.collection('usuarios').doc(user.uid).get();
    const udata = userDoc.exists ? (userDoc.data() || {}) : {};
    let role = udata.role || (Array.isArray(udata.roles) ? udata.roles[0] : null) || 'estudiante';
    
    if (role === 'docente') {
      openDocenteReserveDialog(roomId, roomName);
    } else {
      openStudentReserveDialog(roomId, roomName, presetStart, presetEnd);
    }
  });
}

function openStudentReserveDialog(roomId, roomName, presetStart, presetEnd) {
  const dialog = document.createElement('div');
  dialog.className = 'modal';
  const isPreset = !!(presetStart && presetEnd);
  dialog.innerHTML = `
    <div class="dialog">
      <h3>Reservar: ${roomName}</h3>
      <label>Inicio</label>
      <input id="res-start" type="datetime-local" ${isPreset ? 'readonly' : ''} style="${isPreset ? 'background:#f5f5f5; cursor:not-allowed;' : ''}" />
      <label>Fin</label>
      <input id="res-end" type="datetime-local" ${isPreset ? 'readonly' : ''} style="${isPreset ? 'background:#f5f5f5; cursor:not-allowed;' : ''}" />
      <label style="margin-top:12px;">Motivo de la reserva <span style="color:red;">*</span></label>
      <textarea id="res-motivo" placeholder="Describe por qué necesitas usar esta sala..." required style="width:100%; padding:10px; border:1px solid #ddd; border-radius:4px; min-height:100px; font-family:inherit; font-size:0.9rem;" maxlength="500"></textarea>
      <div style="margin-top:10px;text-align:right;">
        <button id="cancel-res">Cancelar</button>
        <button id="confirm-res" class="btn reserve">Enviar solicitud</button>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);
  if (presetStart) dialog.querySelector('#res-start').value = presetStart;
  if (presetEnd) dialog.querySelector('#res-end').value = presetEnd;
  dialog.querySelector('#cancel-res').addEventListener('click', () => dialog.remove());
  dialog.querySelector('#confirm-res').addEventListener('click', async () => {
    const start = dialog.querySelector('#res-start').value;
    const end = dialog.querySelector('#res-end').value;
    const motivo = dialog.querySelector('#res-motivo').value.trim();
    if (!start || !end) { alert('Seleccione fecha inicio y fin'); return; }
    if (!motivo) { alert('Debe escribir el motivo de la reserva'); return; }
    try {
      await createReservation(roomId, roomName, start, end, motivo);
      alert('Solicitud enviada. Recibirás notificación por correo.');
      dialog.remove();
    } catch (err) { alert(err.message); }
  });
}

function openDocenteReserveDialog(roomId, roomName) {
  const dialog = document.createElement('div');
  dialog.className = 'modal';
  const today = new Date();
  const juneEnd = new Date(today.getFullYear(), 5, 30).toISOString().slice(0, 10); // 30 de junio
  
  dialog.innerHTML = `
    <div class="dialog" style="max-width:500px; max-height:90vh; overflow-y:auto;">
      <h3>Reserva de aula - Docente: ${roomName}</h3>
      
      <label>Materia <span style="color:red;">*</span></label>
      <input id="doc-subject" type="text" placeholder="Ej: Lógica 2" required style="width:100%; padding:10px; border:1px solid #ddd; border-radius:4px; margin-bottom:12px;" />
      
      <label>Carrera <span style="color:red;">*</span></label>
      <input id="doc-career" type="text" placeholder="Ej: Ingeniería de Alimentos" required style="width:100%; padding:10px; border:1px solid #ddd; border-radius:4px; margin-bottom:12px;" />
      
      <label>Selecciona días de la semana <span style="color:red;">*</span></label>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:12px;">
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="doc-day-lunes" value="lunes" /> Lunes
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="doc-day-martes" value="martes" /> Martes
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="doc-day-miercoles" value="miercoles" /> Miércoles
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="doc-day-jueves" value="jueves" /> Jueves
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="doc-day-viernes" value="viernes" /> Viernes
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="doc-day-sabado" value="sabado" /> Sábado
        </label>
      </div>
      
      <label>Hora de inicio <span style="color:red;">*</span></label>
      <input id="doc-start-time" type="time" required style="width:100%; padding:10px; border:1px solid #ddd; border-radius:4px; margin-bottom:12px;" />
      
      <div style="padding:10px; background:#f0f0f0; border-radius:4px; margin-bottom:12px; font-size:0.9rem; color:#666;">
        <strong>Duración:</strong> 2 horas fijas<br/>
        <strong>Hora de fin:</strong> <span id="doc-end-time-display">-</span>
      </div>
      
      <label>Hasta cuándo <span style="color:red;">*</span></label>
      <input id="doc-end-date" type="date" value="${juneEnd}" required style="width:100%; padding:10px; border:1px solid #ddd; border-radius:4px; margin-bottom:12px;" />
      
      <div style="margin-top:16px; text-align:right;">
        <button id="cancel-doc-res" style="padding:10px 16px; border:1px solid #ddd; background:#f5f5f5; border-radius:4px; cursor:pointer; margin-right:8px;">Cancelar</button>
        <button id="confirm-doc-res" class="btn reserve" style="padding:10px 16px; border:none; border-radius:4px; cursor:pointer;">Crear reserva recurrente</button>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);
  
  // Actualizar hora de fin cuando cambie hora de inicio
  const startTimeInput = dialog.querySelector('#doc-start-time');
  const endTimeDisplay = dialog.querySelector('#doc-end-time-display');
  startTimeInput.addEventListener('change', (e) => {
    if (e.target.value) {
      const [h, m] = e.target.value.split(':').map(Number);
      const endH = h + 2;
      const endTimeStr = ('0' + endH).slice(-2) + ':' + ('0' + m).slice(-2);
      endTimeDisplay.textContent = endTimeStr;
    }
  });
  
  dialog.querySelector('#cancel-doc-res').addEventListener('click', () => dialog.remove());
  dialog.querySelector('#confirm-doc-res').addEventListener('click', async () => {
    const subject = dialog.querySelector('#doc-subject').value.trim();
    const career = dialog.querySelector('#doc-career').value.trim();
    const startTime = dialog.querySelector('#doc-start-time').value;
    const endDate = dialog.querySelector('#doc-end-date').value;
    
    const selectedDays = [];
    ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'].forEach(day => {
      if (dialog.querySelector(`#doc-day-${day}`).checked) selectedDays.push(day);
    });
    
    if (!subject || !career || !startTime || !endDate || selectedDays.length === 0) {
      alert('Completa todos los campos'); return;
    }
    
    try {
      await createRecurringReservation(roomId, roomName, startTime, endDate, selectedDays, subject, career);
      alert('Reservas recurrentes creadas exitosamente con prioridad docente.');
      dialog.remove();
    } catch (err) { alert(err.message); }
  });
}

async function createRecurringReservation(roomId, roomName, startTime, endDateStr, selectedDays, subject, career) {
  const user = auth.currentUser;
  if (!user) throw new Error('Usuario no autenticado');
  
  const userDoc = await db.collection('usuarios').doc(user.uid).get();
  const udata = userDoc.exists ? (userDoc.data() || {}) : {};
  const userName = udata.nombre || udata.name || user.email;
  
  const [startHour, startMin] = startTime.split(':').map(Number);
  const endHour = startHour + 2;
  const endDate = new Date(endDateStr);
  
  // Mapeo de días españoles a números (0=domingo, 1=lunes, etc.)
  const dayMap = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
  const dayNumbers = selectedDays.map(d => dayMap[d]);
  
  // Generar reservas para cada semana hasta endDate
  const reservas = [];
  const currentDate = new Date();
  currentDate.setHours(0, 0, 0, 0);
  
  while (currentDate <= endDate) {
    const dayOfWeek = currentDate.getDay();
    if (dayNumbers.includes(dayOfWeek)) {
      const start = new Date(currentDate);
      start.setHours(startHour, startMin, 0, 0);
      const end = new Date(start);
      end.setHours(endHour, startMin, 0, 0);
      
      reservas.push({
        roomId,
        roomName,
        userId: user.uid,
        userEmail: user.email,
        userName,
        role: 'docente',
        subject,
        career,
        start: firebase.firestore.Timestamp.fromDate(start),
        end: firebase.firestore.Timestamp.fromDate(end),
        priority: 2,
        status: 'confirmada',
        isRecurring: true,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    }
    currentDate.setDate(currentDate.getDate() + 1);
  }
  
  // Guardar todas las reservas
  const batch = db.batch();
  reservas.forEach(res => {
    const docRef = db.collection('reservas').doc();
    batch.set(docRef, res);
  });
  
  await batch.commit();
}

async function createReservation(roomId, roomName, startStr, endStr, motivo) {
  const user = auth.currentUser;
  if (!user) throw new Error('Usuario no autenticado');
  const userDoc = await db.collection('usuarios').doc(user.uid).get();
  const udata = userDoc.exists ? (userDoc.data() || {}) : {};
  const role = udata.role || (Array.isArray(udata.roles) ? udata.roles[0] : null) || 'estudiante';
  const userName = udata.nombre || udata.name || user.email;
  const priority = role === 'docente' ? 2 : 1;
  const start = new Date(startStr);
  const end = new Date(endStr);
  if (start >= end) throw new Error('La fecha de fin debe ser posterior al inicio');
  await db.collection('reservas').add({
    roomId,
    roomName,
    userId: user.uid,
    userEmail: user.email,
    userName,
    role,
    start: firebase.firestore.Timestamp.fromDate(start),
    end: firebase.firestore.Timestamp.fromDate(end),
    motivo: motivo || '',
    priority,
    status: 'pendiente',
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
}

async function cancelReservation(reservaId) {
  try {
    await db.collection('reservas').doc(reservaId).update({ status: 'cancelada' });
  } catch (err) {
    throw new Error('Error al cancelar la reserva: ' + err.message);
  }
}

async function cancelRecurringReservation(roomId, startDate, isRecurring) {
  try {
    // Cancelar todas las reservas recurrentes de este docente para esta sala
    const snap = await db.collection('reservas')
      .where('userId', '==', auth.currentUser.uid)
      .where('roomId', '==', roomId)
      .where('isRecurring', '==', true)
      .get();
    
    const batch = db.batch();
    snap.forEach(doc => {
      batch.update(doc.ref, { status: 'cancelada' });
    });
    
    await batch.commit();
  } catch (err) {
    throw new Error('Error al cancelar las reservas: ' + err.message);
  }
}

// Muestra info de usuario y sus reservas
function initUserArea() {
  const info = document.getElementById('user-info') || document.getElementById('admin-user');
  const myReservations = document.getElementById('my-reservations');
  auth.onAuthStateChanged(async (user) => {
    const logoutBtn = document.getElementById('logout-btn');
    if (!user) {
      // No hay usuario autenticado: no redirigimos, sólo limpiamos el área de usuario.
      if (info) info.textContent = '';
      if (myReservations) myReservations.innerHTML = '<p>Inicia sesión para ver tus reservas.</p>';
      if (logoutBtn) logoutBtn.onclick = () => { window.location.href = 'index.html'; };
      return;
    }

    // Usuario autenticado -> poblar datos
    const udoc = await db.collection('usuarios').doc(user.uid).get();
    const udata = udoc.exists ? (udoc.data() || {}) : {};
    // Compatibilidad: `role` o `roles` (array)
    let role = udata.role;
    if (!role && udata.roles) {
      role = Array.isArray(udata.roles) ? udata.roles[0] : udata.roles;
    }
    role = role || 'estudiante';
    const nombre = udata.nombre || udata.name || user.displayName || user.email;
    if (info) info.textContent = `${nombre} · ${role}`;

    // Logout: intentar cerrar sesión correctamente
    if (logoutBtn) {
      logoutBtn.onclick = async () => {
        try { await auth.signOut(); } catch (e) { console.error('Logout error', e); }
        window.location.href = 'index.html';
      };
    }

    // Cargar reservas del usuario (si existe la sección)
    if (myReservations) {
      myReservations.innerHTML = '<p style="text-align:center;color:#999;">Cargando tus reservas...</p>';
      db.collection('reservas').where('userId','==',user.uid).orderBy('createdAt','desc')
        .onSnapshot(snap => {
          myReservations.innerHTML = '';
          if (snap.empty) {
            myReservations.innerHTML = '<p style="text-align:center;color:#999;padding:20px;">No tienes reservas aún. ¡Reserva una sala!</p>';
            return;
          }
          
          // Agrupar por estado
          const byStatus = { pendiente: [], aprobada: [], confirmada: [], cancelada: [] };
          snap.forEach(doc => {
            const r = doc.data();
            const status = r.status || 'pendiente';
            if (!byStatus[status]) byStatus[status] = [];
            byStatus[status].push({ id: doc.id, ...r });
          });
          
          // Renderizar por grupos
          const statuses = ['pendiente', 'aprobada', 'confirmada', 'cancelada'];
          statuses.forEach(status => {
            if (byStatus[status].length > 0) {
              const title = document.createElement('h3');
              const statusLabels = { pendiente: 'Pendiente', aprobada: 'Aprobada', confirmada: 'Confirmada', cancelada: 'Cancelada' };
              title.textContent = statusLabels[status];
              myReservations.appendChild(title);
              
              byStatus[status].forEach(r => {
                const card = document.createElement('div');
                card.className = `reservation-card ${status}`;
                card.style.display = 'flex';
                card.style.justifyContent = 'space-between';
                card.style.alignItems = 'center';
                card.style.marginBottom = '12px';
                
                const startDate = r.start && r.start.toDate ? r.start.toDate() : new Date(r.start);
                const endDate = r.end && r.end.toDate ? r.end.toDate() : new Date(r.end);
                
                const fechaStr = startDate.toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
                const horaStr = startDate.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) + ' - ' + endDate.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
                
                const infoDiv = document.createElement('div');
                infoDiv.style.flex = '1';
                const motivo = r.motivo || r.razon || '';
                infoDiv.innerHTML = `
                  <h4 style="margin:0 0 4px 0;">${r.roomName || 'Sala sin nombre'}</h4>
                  <p style="margin:2px 0; font-size:0.9rem; color:#666;">${fechaStr}</p>
                  <p style="margin:2px 0; font-size:0.9rem; color:#666;">🕐 ${horaStr}</p>
                  ${r.subject ? '<p style="margin:2px 0; font-size:0.9rem; color:#666;"><strong>📚 Materia:</strong> ' + r.subject + '</p>' : ''}
                  ${r.career ? '<p style="margin:2px 0; font-size:0.9rem; color:#666;"><strong>🎓 Carrera:</strong> ' + r.career + '</p>' : ''}
                  ${motivo ? '<p style="margin:4px 0; font-size:0.85rem; color:#555; background:#f0f0f0; padding:6px 8px; border-radius:4px; border-left:3px solid #4db8a8;"><strong>📝 Motivo:</strong> ' + (motivo.length > 100 ? motivo.substring(0,100)+'...' : motivo) + '</p>' : ''}
                `;
                
                const actionsDiv = document.createElement('div');
                actionsDiv.style.display = 'flex';
                actionsDiv.style.gap = '8px';
                actionsDiv.style.alignItems = 'center';
                
                const statusBadge = document.createElement('span');
                statusBadge.className = 'status-badge';
                statusBadge.textContent = status.toUpperCase();
                statusBadge.style.padding = '6px 12px';
                statusBadge.style.borderRadius = '4px';
                statusBadge.style.fontSize = '0.85rem';
                statusBadge.style.fontWeight = '600';
                statusBadge.style.whiteSpace = 'nowrap';
                
                // Solo mostrar botón cancelar para pendientes y aprobadas (NO para confirmadas - horarios fijos)
                if ((status === 'aprobada' || status === 'pendiente') && !r.isRecurring) {
                  const cancelBtn = document.createElement('button');
                  cancelBtn.textContent = 'Cancelar';
                  cancelBtn.style.padding = '6px 12px';
                  cancelBtn.style.background = '#dc2626';
                  cancelBtn.style.color = '#fff';
                  cancelBtn.style.border = 'none';
                  cancelBtn.style.borderRadius = '4px';
                  cancelBtn.style.cursor = 'pointer';
                  cancelBtn.style.fontSize = '0.85rem';
                  cancelBtn.addEventListener('click', async () => {
                    if (confirm('¿Estás seguro de que deseas cancelar esta reserva?')) {
                      await cancelReservation(r.id);
                    }
                  });
                  actionsDiv.appendChild(cancelBtn);
                } else if (status === 'confirmada' && r.isRecurring) {
                  // Para horarios fijos recurrentes, mostrar ícono de bloqueo en lugar de botón
                  const lockIcon = document.createElement('span');
                  lockIcon.textContent = '🔒 Horario fijo';
                  lockIcon.style.fontSize = '0.8rem';
                  lockIcon.style.color = '#8b5cf6';
                  lockIcon.style.fontWeight = '600';
                  actionsDiv.appendChild(lockIcon);
                }
                
                actionsDiv.appendChild(statusBadge);
                card.appendChild(infoDiv);
                card.appendChild(actionsDiv);
                myReservations.appendChild(card);
              });
            }
          });
        });
    }
  });
}

// Auto-initialize when included
// Mostrar detalle de sala con reservas
async function showRoomDetail(roomId) {
  const modalRoot = document.getElementById('room-detail-modal');
  if (!modalRoot) return;
  // buscar sala en cache
  let room = roomsCache.find(r => r.id === roomId);
  if (!room) {
    const ds = await db.collection('detallesSala').doc(roomId).get();
    room = ds.exists ? { id: ds.id, ...(ds.data()||{}) } : null;
  }
  if (!room) return;
  modalRoot.style.display = 'block';
  modalRoot.innerHTML = `
    <div class="modal-overlay"></div>
    <div class="modal-dialog">
      <button class="modal-close">×</button>
      <div class="detail-grid">
        <div class="detail-image"><img src="${room.imagenUrl || room.image || 'https://source.unsplash.com/600x400/?classroom'}" alt="${room.nombre || room.name}"></div>
        <div class="detail-body">
          <h2>${room.nombre || room.name}</h2>
          <p>${room.descripcion || room.description || ''}</p>
          <p><strong>Capacidad:</strong> ${room.capacidad || room.capacity || 'N/A'}</p>
          <div class="calendar-controls">
            <label>Selecciona día: <input type="date" id="detail-date" /></label>
          </div>
          <div id="detail-slots"><em>Seleccione un día para ver disponibilidad.</em></div>
          <div style="margin-top:10px;text-align:right;"><button id="detail-reserve" class="btn reserve">Reservar</button></div>
        </div>
      </div>
    </div>
  `;
  modalRoot.querySelector('.modal-close').addEventListener('click', () => modalRoot.style.display = 'none');
  modalRoot.querySelector('.modal-overlay').addEventListener('click', () => modalRoot.style.display = 'none');
  modalRoot.querySelector('#detail-reserve').addEventListener('click', () => {
    openReserveDialog(roomId, (room.nombre || room.name));
  });
  // setup calendar controls
  const dateInput = modalRoot.querySelector('#detail-date');
  const slotsRoot = modalRoot.querySelector('#detail-slots');
  // set default date to today
  const today = new Date();
  if (dateInput) dateInput.value = today.toISOString().slice(0,10);
  async function loadSlotsForDate(dateStr) {
    if (!dateStr) return;
    slotsRoot.innerHTML = '<p>Cargando disponibilidad...</p>';
    // determine opening/closing from room, fallback
    const opening = room.horario_apertura || room.horarioApertura || '08:00';
    const closing = room.horario_cierre || room.horarioCierre || '18:00';
    const [oh, om] = opening.split(':').map(Number);
    const [ch, cm] = closing.split(':').map(Number);
    const startDay = new Date(dateStr + 'T00:00:00');
    const endDay = new Date(dateStr + 'T23:59:59');
    try {
      const snap = await db.collection('reservas')
        .where('roomId','==',roomId)
        .where('start','>=',firebase.firestore.Timestamp.fromDate(startDay))
        .where('start','<=',firebase.firestore.Timestamp.fromDate(endDay))
        .orderBy('start')
        .get();
      const reservas = [];
      snap.forEach(d => reservas.push({ id: d.id, ...d.data() }));

      // build hourly slots
      const slots = [];
      let cur = new Date(dateStr + 'T' + (('0'+oh).slice(-2)) + ':00:00');
      const endLimit = new Date(dateStr + 'T' + (('0'+ch).slice(-2)) + ':00:00');
      while (cur < endLimit) {
        const slotStart = new Date(cur);
        const slotEnd = new Date(cur); slotEnd.setHours(slotEnd.getHours() + 1);
        // check overlap
        const occ = reservas.find(r => {
          const rs = r.start && r.start.toDate ? r.start.toDate() : new Date(r.start);
          const re = r.end && r.end.toDate ? r.end.toDate() : new Date(r.end);
          return rs < slotEnd && re > slotStart;
        });
        slots.push({ start: new Date(slotStart), end: new Date(slotEnd), occupied: !!occ, reservation: occ || null });
        cur.setHours(cur.getHours() + 1);
      }

      // render slots
      slotsRoot.innerHTML = '';
      const list = document.createElement('div'); list.className = 'reservation-list';
      slots.forEach(s => {
        const el = document.createElement('div'); el.className = 'slot';
        if (s.occupied) {
          const r = s.reservation;
          el.classList.add('occupied');
          const who = r.userName || r.userEmail || r.userId || 'Usuario';
          el.innerHTML = `<strong>${s.start.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</strong> — Ocupado<br><small>${who} · ${r.role || ''}</small>`;
        } else {
          el.classList.add('available');
          const startISO = toLocalDatetimeString(s.start);
          const endISO = toLocalDatetimeString(s.end);
          el.innerHTML = `<strong>${s.start.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</strong> — Disponible <button class="btn reserve small">Reservar</button>`;
          el.querySelector('button.reserve').addEventListener('click', () => {
            openReserveDialog(roomId, (room.nombre || room.name), startISO, endISO);
          });
        }
        list.appendChild(el);
      });
      slotsRoot.appendChild(list);
    } catch (err) {
      console.error('Error cargando reservas:', err);
      // Mostrar mensaje de error detallado en UI para facilitar depuración local
      if (slotsRoot) slotsRoot.innerHTML = `<pre style="color:#b00">Error cargando disponibilidad:\n${err.message}</pre>`;
    }
  }
  // helper to format a Date to datetime-local value
  function toLocalDatetimeString(d) {
    const pad = (n) => (n<10?'0'+n:n);
    const yyyy = d.getFullYear();
    const mm = pad(d.getMonth()+1);
    const dd = pad(d.getDate());
    const hh = pad(d.getHours());
    const min = pad(d.getMinutes());
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
  }
  // load initial
  if (dateInput) {
    await loadSlotsForDate(dateInput.value);
    dateInput.addEventListener('change', (e) => loadSlotsForDate(e.target.value));
  }
}

// Auto-initialize when included
window.addEventListener('load', () => {
  loadRooms();
  initUserArea();
  // setup filtros
  const search = document.getElementById('search-input');
  const tags = document.getElementById('tag-filters');
  if (search) search.addEventListener('input', (e) => filterRooms({ query: e.target.value, tag: document.querySelector('.tag.active') ? document.querySelector('.tag.active').dataset.tag : 'Todo' }));
  if (tags) {
    tags.addEventListener('click', (e) => {
      if (!e.target.classList.contains('tag')) return;
      tags.querySelectorAll('.tag').forEach(t => t.classList.remove('active'));
      e.target.classList.add('active');
      const tag = e.target.dataset.tag;
      filterRooms({ query: search ? search.value : '', tag });
    });
  }
  // activar primer tag
  const firstTag = document.querySelector('.tag'); if (firstTag) firstTag.classList.add('active');
  // schedule controls
  const scheduleDate = document.getElementById('schedule-date');
  const scheduleSede = document.getElementById('schedule-sede');
  if (scheduleDate) scheduleDate.value = new Date().toISOString().slice(0,10);
  async function refreshSchedule() {
    const d = scheduleDate ? scheduleDate.value : null;
    const sede = scheduleSede ? scheduleSede.value : 'all';
    await renderSchedule(d, sede);
  }
  if (scheduleDate) scheduleDate.addEventListener('change', refreshSchedule);
  if (scheduleSede) scheduleSede.addEventListener('change', refreshSchedule);
  // initial
  refreshSchedule();
});

// Render schedule grid for a given date (YYYY-MM-DD) and sede filter
async function renderSchedule(dateStr, sedeFilter = 'all') {
  const grid = document.getElementById('schedule-grid');
  if (!grid || !dateStr) return;
  
  grid.innerHTML = '<p>Cargando salas...</p>';
  
  try {
    // Filtrar salas por sede si es necesario
    let salas = roomsCache.filter(r => (r.activo || r.active) && (sedeFilter === 'all' || r.ubicacionSede === sedeFilter || r.sede === sedeFilter));
    if (!salas.length) {
      grid.innerHTML = '<p>No hay salas disponibles para la sede seleccionada.</p>';
      return;
    }

    grid.innerHTML = '';
    const container = document.createElement('div');
    container.style.padding = '12px';

    // Mostrar solo las salas disponibles (sin detalles de horarios)
    salas.forEach(sala => {
      const card = document.createElement('div');
      card.style.background = 'linear-gradient(135deg, #e8f8ef 0%, #e0f6e9 100%)';
      card.style.borderLeft = '5px solid #10b981';
      card.style.padding = '14px';
      card.style.borderRadius = '8px';
      card.style.marginBottom = '12px';
      card.style.display = 'flex';
      card.style.alignItems = 'center';
      card.style.justifyContent = 'space-between';

      const info = document.createElement('div');
      info.style.flex = '1';
      
      const nombre = document.createElement('div');
      nombre.style.fontWeight = '600';
      nombre.style.fontSize = '1rem';
      nombre.style.color = '#0b6e4f';
      nombre.style.marginBottom = '4px';
      nombre.textContent = sala.nombre || sala.name || 'Sala sin nombre';
      
      const estado = document.createElement('div');
      estado.style.fontSize = '0.9rem';
      estado.style.color = '#10b981';
      estado.textContent = '✓ Disponible';
      
      info.appendChild(nombre);
      info.appendChild(estado);
      card.appendChild(info);

      const btn = document.createElement('button');
      btn.className = 'btn reserve';
      btn.style.marginLeft = '12px';
      btn.textContent = 'Reservar';
      btn.addEventListener('click', () => openReserveDialog(sala.id, (sala.nombre || sala.name)));
      card.appendChild(btn);

      container.appendChild(card);
    });

    grid.appendChild(container);
  } catch (err) {
    console.error('Error loading schedule:', err);
    grid.innerHTML = '<p>Error al cargar salas disponibles.</p>';
  }
}

// Helper function para convertir Date a datetime-local string
function toLocalDatetimeStringFn(d) {
  const pad = (n) => (n < 10 ? '0' + n : n);
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const min = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
} 