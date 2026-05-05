// docente.js - Gestión de horarios recurrentes para docentes

// Cargar información del usuario docente
auth.onAuthStateChanged(async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }
  
  const userDoc = await db.collection('usuarios').doc(user.uid).get();
  const udata = userDoc.exists ? (userDoc.data() || {}) : {};
  let isDocente = false;
  
  if (udata.role === 'docente') isDocente = true;
  if (!isDocente && Array.isArray(udata.roles) && udata.roles.includes('docente')) isDocente = true;
  
  // Mostrar info del usuario
  const userEl = document.getElementById('user-info');
  const displayName = udata.nombre || udata.name || user.email;
  if (userEl) userEl.textContent = displayName;
  
  // Cargar salas disponibles
  loadRooms();
  
  // Cargar horarios recurrentes si es docente
  if (isDocente) {
    loadRecurringSchedules(user.uid);
    
    // Botón para crear nuevo horario
    const btnNewSchedule = document.getElementById('btn-new-schedule');
    if (btnNewSchedule) {
      btnNewSchedule.addEventListener('click', () => openNewScheduleDialog(user.uid));
    }
  } else {
    // Si no es docente, ocultar sección de horarios
    const section = document.querySelector('section:has(#btn-new-schedule)');
    if (section) section.style.display = 'none';
  }
  
  // Cargar reservas del docente
  loadDocenteReservations(user.uid);
  
  // Logout
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try { await auth.signOut(); } catch (e) { console.error(e); }
      window.location.href = 'index.html';
    });
  }
});

// Cargar horarios recurrentes creados por el docente
async function loadRecurringSchedules(userId) {
  const container = document.getElementById('recurring-schedules-container');
  if (!container) return;
  
  try {
    // Buscar reservas recurrentes confirmadas
    const now = new Date();
    const snap = await db.collection('reservas')
      .where('userId', '==', userId)
      .where('isRecurring', '==', true)
      .get();
    
    if (snap.empty) {
      container.innerHTML = '<p style="color:#999;text-align:center;padding:20px;">No tienes horarios recurrentes.</p>';
      return;
    }
    
    // Filtrar confirmadas y futuras
    let nextReservation = null;
    snap.forEach(doc => {
      const res = doc.data();
      if (res.status === 'confirmada') {
        const startDate = res.start.toDate();
        if (startDate > now && !nextReservation) {
          nextReservation = { id: doc.id, ...res };
        }
      }
    });
    
    if (!nextReservation) {
      container.innerHTML = '<p style="color:#999;text-align:center;padding:20px;">No tienes horarios recurrentes próximos.</p>';
      return;
    }
    
    container.innerHTML = '';
    const card = createRecurringReservationCard(nextReservation, null, null);
    container.appendChild(card);
  } catch (err) {
    console.error('Error cargando horarios:', err);
    container.innerHTML = '';
  }
}

// Crear tarjeta de reserva recurrente (mostrada como sala)
function createRecurringReservationCard(reservation, horario, horarioId) {
  const card = document.createElement('div');
  card.style.cssText = `
    background: white;
    border-radius: 12px;
    padding: 20px;
    border: 2px solid #8b5cf6;
    box-shadow: 0 4px 6px rgba(0,0,0,0.1);
  `;
  
  const startDate = reservation.start.toDate();
  const endDate = reservation.end.toDate();
  
  card.innerHTML = `
    <div style="margin-bottom:16px;">
      <h3 style="margin:0 0 4px 0;color:#234b3a;font-size:1.3rem;">📍 ${reservation.roomName}</h3>
      <p style="margin:0;color:#666;font-size:0.9rem;">Horario Recurrente Confirmado</p>
    </div>
    
    <div style="display:grid;gap:12px;margin-bottom:16px;">
      <div style="padding:12px;background:#f9f9f9;border-radius:8px;border-left:4px solid #8b5cf6;">
        <strong style="color:#234b3a;font-size:0.95rem;">📚 Materia</strong><br>
        <span style="font-size:0.95rem;color:#333;">${reservation.subject || 'N/A'}</span>
      </div>
      
      <div style="padding:12px;background:#f9f9f9;border-radius:8px;border-left:4px solid #8b5cf6;">
        <strong style="color:#234b3a;font-size:0.95rem;">🎓 Carrera</strong><br>
        <span style="font-size:0.95rem;color:#333;">${reservation.career || 'N/A'}</span>
      </div>
      
      <div style="padding:12px;background:#f9f9f9;border-radius:8px;border-left:4px solid #8b5cf6;">
        <strong style="color:#234b3a;font-size:0.95rem;">📅 Próxima Clase</strong><br>
        <span style="font-size:0.95rem;color:#333;">${startDate.toLocaleDateString('es-CO', {weekday:'long', year:'numeric', month:'long', day:'numeric'})}</span>
      </div>
      
      <div style="padding:12px;background:#f9f9f9;border-radius:8px;border-left:4px solid #8b5cf6;">
        <strong style="color:#234b3a;font-size:0.95rem;">🕐 Horario</strong><br>
        <span style="font-size:0.95rem;color:#333;">
          ${startDate.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} - ${endDate.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
        </span>
      </div>
    </div>
    
    <div style="display:flex;gap:10px;margin-top:16px;">
      <button id="cancel-this-day" style="flex:1;padding:12px;background:#dc2626;color:white;border:none;border-radius:6px;cursor:pointer;font-weight:600;font-size:0.9rem;">
        ❌ Cancelar Esta Clase
      </button>
    </div>
  `;  
  const cancelBtn = card.querySelector('#cancel-this-day');
  
  cancelBtn.addEventListener('click', () => {
    if (confirm('¿Cancelar solo esta clase del ' + startDate.toLocaleDateString() + '?')) {
      cancelRecurringReservationDay(reservation.id);
    }
  });
  
  return card;
}

// Abrir diálogo para crear nuevo horario
function openNewScheduleDialog(userId) {
  const dialog = document.createElement('div');
  dialog.className = 'modal';
  
  const today = new Date();
  const defaultEndDate = new Date(today.getFullYear(), 5, 30).toISOString().slice(0, 10);
  
  dialog.innerHTML = `
    <div class="dialog" style="max-width:600px;max-height:90vh;overflow-y:auto;">
      <h3>Crear Nuevo Horario Recurrente</h3>
      
      <label style="display:block;margin-bottom:12px;">
        <strong>Materia <span style="color:red;">*</span></strong><br>
        <input id="new-materia" type="text" placeholder="Ej: Lógica 2, Cálculo, etc." 
          style="width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;margin-top:4px;" required />
      </label>
      
      <label style="display:block;margin-bottom:12px;">
        <strong>Carrera <span style="color:red;">*</span></strong><br>
        <input id="new-carrera" type="text" placeholder="Ej: Ingeniería de Alimentos, Sistemas, etc." 
          style="width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;margin-top:4px;" required />
      </label>
      
      <label style="display:block;margin-bottom:12px;">
        <strong>Sala <span style="color:red;">*</span></strong><br>
        <select id="new-sala" style="width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;margin-top:4px;" required>
          <option value="">Selecciona una sala...</option>
        </select>
      </label>
      
      <label style="display:block;margin-bottom:12px;">
        <strong>Días de la semana <span style="color:red;">*</span></strong><br>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="new-dia-lunes" value="lunes" />
            <span>Lunes</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="new-dia-martes" value="martes" />
            <span>Martes</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="new-dia-miercoles" value="miercoles" />
            <span>Miércoles</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="new-dia-jueves" value="jueves" />
            <span>Jueves</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="new-dia-viernes" value="viernes" />
            <span>Viernes</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="new-dia-sabado" value="sabado" />
            <span>Sábado</span>
          </label>
        </div>
      </label>
      
      <label style="display:block;margin-bottom:12px;">
        <strong>Hora de inicio <span style="color:red;">*</span></strong><br>
        <input id="new-hora-inicio" type="time" 
          style="width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;margin-top:4px;" required />
      </label>
      
      <div style="padding:12px;background:#f0f0f0;border-radius:4px;margin-bottom:12px;font-size:0.9rem;">
        <strong>Duración:</strong> 2 horas fijas<br>
        <strong>Hora de fin:</strong> <span id="new-hora-fin-display">-</span>
      </div>
      
      <label style="display:block;margin-bottom:16px;">
        <strong>Válido hasta <span style="color:red;">*</span></strong><br>
        <input id="new-fecha-fin" type="date" value="${defaultEndDate}"
          style="width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;margin-top:4px;" required />
      </label>
      
      <div style="margin-top:16px;text-align:right;gap:8px;display:flex;">
        <button id="cancel-new-schedule" style="padding:10px 16px;border:1px solid #ddd;background:#f5f5f5;border-radius:4px;cursor:pointer;">
          Cancelar
        </button>
        <button id="confirm-new-schedule" class="btn reserve" style="padding:10px 16px;border:none;border-radius:4px;cursor:pointer;">
          Crear Horario
        </button>
      </div>
    </div>
  `;
  
  document.body.appendChild(dialog);
  
  // Llenar select de salas
  const salaSelect = dialog.querySelector('#new-sala');
  roomsCache.forEach(room => {
    const option = document.createElement('option');
    option.value = room.id;
    option.textContent = `${room.nombre || room.name} (${room.ubicacionSede || 'Sin sede'})`;
    salaSelect.appendChild(option);
  });
  
  // Actualizar hora de fin al cambiar hora de inicio
  const horaInicio = dialog.querySelector('#new-hora-inicio');
  const horaFinDisplay = dialog.querySelector('#new-hora-fin-display');
  horaInicio.addEventListener('change', (e) => {
    if (e.target.value) {
      const [h, m] = e.target.value.split(':').map(Number);
      const endH = h + 2;
      const endTimeStr = ('0' + endH).slice(-2) + ':' + ('0' + m).slice(-2);
      horaFinDisplay.textContent = endTimeStr;
    }
  });
  
  // Eventos de botones
  dialog.querySelector('#cancel-new-schedule').addEventListener('click', () => dialog.remove());
  dialog.querySelector('#confirm-new-schedule').addEventListener('click', () => {
    const materia = dialog.querySelector('#new-materia').value.trim();
    const carrera = dialog.querySelector('#new-carrera').value.trim();
    const salaId = dialog.querySelector('#new-sala').value;
    const horaInicio = dialog.querySelector('#new-hora-inicio').value;
    const fechaFin = dialog.querySelector('#new-fecha-fin').value;
    
    const dias = [];
    ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'].forEach(day => {
      if (dialog.querySelector(`#new-dia-${day}`).checked) dias.push(day);
    });
    
    if (!materia || !carrera || !salaId || !horaInicio || !fechaFin || dias.length === 0) {
      alert('Completa todos los campos requeridos');
      return;
    }
    
    createNewSchedule(userId, materia, carrera, salaId, dias, horaInicio, fechaFin);
    dialog.remove();
  });
}

// Crear nuevo horario recurrente
async function createNewSchedule(userId, materia, carrera, salaId, dias, horaInicio, fechaFin) {
  try {
    const user = auth.currentUser;
    if (!user) throw new Error('Usuario no autenticado');
    
    // Obtener información de la sala
    const salaDoc = await db.collection('detallesSala').doc(salaId).get();
    const salaData = salaDoc.exists ? salaDoc.data() : {};
    const roomName = salaData.nombre || salaData.name || 'Sala desconocida';
    
    // Calcular hora de fin (2 horas después)
    const [horaI, minI] = horaInicio.split(':').map(Number);
    const horaFin = ('0' + (horaI + 2)).slice(-2) + ':' + ('0' + minI).slice(-2);
    
    // Guardar horario recurrente en la BD
    const horarioRef = await db.collection('horarios_recurrentes').add({
      userId: userId,
      userEmail: user.email,
      userName: user.displayName || user.email,
      roomId: salaId,
      roomName: roomName,
      materia: materia,
      carrera: carrera,
      dias: dias,
      horaInicio: horaInicio,
      horaFin: horaFin,
      fechaFin: fechaFin,
      activo: true,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    
    // Generar reservas individuales para cada semana
    await generateRecurringReservations(user, salaId, roomName, horaI, minI, dias, fechaFin, materia, carrera);
    
    alert('✓ Horario recurrente creado exitosamente');
    loadRecurringSchedules(userId);
  } catch (err) {
    alert('Error: ' + err.message);
    console.error(err);
  }
}

// Generar reservas individuales a partir de un horario recurrente
async function generateRecurringReservations(user, salaId, roomName, startHour, startMin, selectedDays, endDateStr, subject, career) {
  const dayMap = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
  const dayNumbers = selectedDays.map(d => dayMap[d]);
  const endDate = new Date(endDateStr);
  
  const reservas = [];
  const currentDate = new Date();
  currentDate.setHours(0, 0, 0, 0);
  
  while (currentDate <= endDate) {
    const dayOfWeek = currentDate.getDay();
    if (dayNumbers.includes(dayOfWeek)) {
      const start = new Date(currentDate);
      start.setHours(startHour, startMin, 0, 0);
      const end = new Date(start);
      end.setHours(startHour + 2, startMin, 0, 0);
      
      reservas.push({
        roomId: salaId,
        roomName: roomName,
        userId: user.uid,
        userEmail: user.email,
        userName: user.displayName || user.email,
        role: 'docente',
        subject: subject,
        career: career,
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
  
  // Guardar todas las reservas en batch
  const batch = db.batch();
  reservas.forEach(res => {
    const docRef = db.collection('reservas').doc();
    batch.set(docRef, res);
  });
  
  await batch.commit();
}

// Alternar estado de horario
async function toggleScheduleStatus(horarioId, currentStatus) {
  try {
    await db.collection('horarios_recurrentes').doc(horarioId).update({
      activo: !currentStatus
    });
    
    // Actualizar estado de las reservas asociadas
    const snap = await db.collection('reservas')
      .where('isRecurring', '==', true)
      .where('createdAt', '>=', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000))
      .get();
    
    const batch = db.batch();
    snap.docs.forEach(doc => {
      batch.update(doc.ref, { 
        status: !currentStatus ? 'confirmada' : 'cancelada' 
      });
    });
    await batch.commit();
    
    const user = auth.currentUser;
    if (user) loadRecurringSchedules(user.uid);
    alert(!currentStatus ? 'Horario activado' : 'Horario desactivado');
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

// Eliminar horario recurrente
async function deleteSchedule(horarioId) {
  try {
    // Obtener información del horario
    const horarioDoc = await db.collection('horarios_recurrentes').doc(horarioId).get();
    const horario = horarioDoc.data();
    
    // Eliminar todas las reservas asociadas a este horario recurrente
    const snap = await db.collection('reservas')
      .where('isRecurring', '==', true)
      .where('roomId', '==', horario.roomId)
      .where('userId', '==', horario.userId)
      .get();
    
    const batch = db.batch();
    snap.docs.forEach(doc => {
      batch.delete(doc.ref);
    });
    batch.delete(db.collection('horarios_recurrentes').doc(horarioId));
    
    await batch.commit();
    
    alert('Horario recurrente eliminado');
    const user = auth.currentUser;
    if (user) loadRecurringSchedules(user.uid);
  } catch (err) {
    alert('Error al eliminar: ' + err.message);
  }
}

// Cargar reservas del docente
async function loadDocenteReservations(userId) {
  const container = document.getElementById('my-reservations');
  if (!container) return;
  
  try {
    const snap = await db.collection('reservas')
      .where('userId', '==', userId)
      .orderBy('start', 'desc')
      .limit(20)
      .get();
    
    if (snap.empty) {
      container.innerHTML = '<p style="color:#999;">No tienes reservas.</p>';
      return;
    }
    
    container.innerHTML = '';
    const table = document.createElement('table');
    table.style.cssText = 'width:100%;border-collapse:collapse;';
    table.innerHTML = `
      <thead style="background:#f5f5f5;border-bottom:2px solid #ddd;">
        <tr>
          <th style="padding:12px;text-align:left;border:1px solid #ddd;">Sala</th>
          <th style="padding:12px;text-align:left;border:1px solid #ddd;">Fecha/Hora</th>
          <th style="padding:12px;text-align:left;border:1px solid #ddd;">Materia</th>
          <th style="padding:12px;text-align:left;border:1px solid #ddd;">Estado</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;
    
    const tbody = table.querySelector('tbody');
    snap.forEach(doc => {
      const res = doc.data();
      const startDate = res.start.toDate();
      const endDate = res.end.toDate();
      let statusColor = '#fbbf24'; // amarillo por defecto
      let statusLabel = res.status ? res.status.charAt(0).toUpperCase() + res.status.slice(1) : 'Pendiente';
      
      if (res.status === 'confirmada') { 
        statusColor = '#8b5cf6'; // púrpura para horarios fijos
        statusLabel = '🔒 Horario fijo';
      } else if (res.status === 'aprobada') {
        statusColor = '#10b981'; // verde
      } else if (res.status === 'rechazada') {
        statusColor = '#ef4444'; // rojo
      }
      
      const row = document.createElement('tr');
      row.style.cssText = 'border-bottom:1px solid #eee;';
      row.innerHTML = `
        <td style="padding:12px;border:1px solid #ddd;">${res.roomName}</td>
        <td style="padding:12px;border:1px solid #ddd;">
          ${startDate.toLocaleDateString()}<br>
          <strong style="color:#666;">${startDate.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})} - 
          ${endDate.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</strong>
        </td>
        <td style="padding:12px;border:1px solid #ddd;">${res.subject || 'N/A'}</td>
        <td style="padding:12px;border:1px solid #ddd;color:white;background:${statusColor};border-radius:4px;text-align:center;font-weight:600;">
          ${statusLabel}
        </td>
      `;
      tbody.appendChild(row);
    });
    
    container.appendChild(table);
  } catch (err) {
    console.error('Error cargando reservas:', err);
    container.innerHTML = '<p style="color:red;">Error al cargar reservas</p>';
  }
}

// Cancelar una clase específica (solo ese día)
async function cancelRecurringReservationDay(reservationId) {
  try {
    await db.collection('reservas').doc(reservationId).update({
      status: 'cancelada'
    });
    
    alert('✓ Clase cancelada');
    const user = auth.currentUser;
    if (user) {
      loadRecurringSchedules(user.uid);
      loadDocenteReservations(user.uid);
    }
  } catch (err) {
    alert('Error al cancelar: ' + err.message);
  }
}

// Abrir diálogo para editar horario recurrente
function openEditScheduleDialog(userId, horarioId, horario) {
  const dialog = document.createElement('div');
  dialog.className = 'modal';
  
  const defaultEndDate = new Date(horario.fechaFin).toISOString().slice(0, 10);
  
  dialog.innerHTML = `
    <div class="dialog" style="max-width:600px;max-height:90vh;overflow-y:auto;">
      <h3>Editar Horario Recurrente</h3>
      <p style="color:#666;font-size:0.9rem;">Al guardar, se eliminarán todas las clases anteriores y se crearán nuevas.</p>
      
      <label style="display:block;margin-bottom:12px;">
        <strong>Materia <span style="color:red;">*</span></strong><br>
        <input id="edit-materia" type="text" value="${horario.materia || ''}" 
          style="width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;margin-top:4px;" required />
      </label>
      
      <label style="display:block;margin-bottom:12px;">
        <strong>Carrera <span style="color:red;">*</span></strong><br>
        <input id="edit-carrera" type="text" value="${horario.carrera || ''}" 
          style="width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;margin-top:4px;" required />
      </label>
      
      <label style="display:block;margin-bottom:12px;">
        <strong>Sala <span style="color:red;">*</span></strong><br>
        <select id="edit-sala" style="width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;margin-top:4px;" required>
          <option value="">Selecciona una sala...</option>
        </select>
      </label>
      
      <label style="display:block;margin-bottom:12px;">
        <strong>Días de la semana <span style="color:red;">*</span></strong><br>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="edit-dia-lunes" value="lunes" />
            <span>Lunes</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="edit-dia-martes" value="martes" />
            <span>Martes</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="edit-dia-miercoles" value="miercoles" />
            <span>Miércoles</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="edit-dia-jueves" value="jueves" />
            <span>Jueves</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="edit-dia-viernes" value="viernes" />
            <span>Viernes</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="edit-dia-sabado" value="sabado" />
            <span>Sábado</span>
          </label>
        </div>
      </label>
      
      <label style="display:block;margin-bottom:12px;">
        <strong>Hora de inicio <span style="color:red;">*</span></strong><br>
        <input id="edit-hora-inicio" type="time" value="${horario.horaInicio || ''}" 
          style="width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;margin-top:4px;" required />
      </label>
      
      <div style="padding:12px;background:#f0f0f0;border-radius:4px;margin-bottom:12px;font-size:0.9rem;">
        <strong>Duración:</strong> 2 horas fijas<br>
        <strong>Hora de fin:</strong> <span id="edit-hora-fin-display">${horario.horaFin || '-'}</span>
      </div>
      
      <label style="display:block;margin-bottom:16px;">
        <strong>Válido hasta <span style="color:red;">*</span></strong><br>
        <input id="edit-fecha-fin" type="date" value="${defaultEndDate}"
          style="width:100%;padding:8px;border:1px solid #ddd;border-radius:4px;margin-top:4px;" required />
      </label>
      
      <div style="margin-top:16px;text-align:right;gap:8px;display:flex;">
        <button id="cancel-edit-schedule" style="padding:10px 16px;border:1px solid #ddd;background:#f5f5f5;border-radius:4px;cursor:pointer;">
          Cancelar
        </button>
        <button id="confirm-edit-schedule" class="btn reserve" style="padding:10px 16px;border:none;border-radius:4px;cursor:pointer;">
          Guardar Cambios
        </button>
      </div>
    </div>
  `;
  
  document.body.appendChild(dialog);
  
  // Pre-llenar salas
  const salaSelect = dialog.querySelector('#edit-sala');
  roomsCache.forEach(room => {
    const option = document.createElement('option');
    option.value = room.id;
    option.textContent = `${room.nombre || room.name} (${room.ubicacionSede || 'Sin sede'})`;
    if (room.id === horario.roomId) option.selected = true;
    salaSelect.appendChild(option);
  });
  
  // Pre-seleccionar días
  (horario.dias || []).forEach(day => {
    const checkbox = dialog.querySelector(`#edit-dia-${day}`);
    if (checkbox) checkbox.checked = true;
  });
  
  // Actualizar hora de fin al cambiar hora de inicio
  const horaInicio = dialog.querySelector('#edit-hora-inicio');
  const horaFinDisplay = dialog.querySelector('#edit-hora-fin-display');
  horaInicio.addEventListener('change', (e) => {
    if (e.target.value) {
      const [h, m] = e.target.value.split(':').map(Number);
      const endH = h + 2;
      const endTimeStr = ('0' + endH).slice(-2) + ':' + ('0' + m).slice(-2);
      horaFinDisplay.textContent = endTimeStr;
    }
  });
  
  // Eventos de botones
  dialog.querySelector('#cancel-edit-schedule').addEventListener('click', () => dialog.remove());
  dialog.querySelector('#confirm-edit-schedule').addEventListener('click', () => {
    const materia = dialog.querySelector('#edit-materia').value.trim();
    const carrera = dialog.querySelector('#edit-carrera').value.trim();
    const salaId = dialog.querySelector('#edit-sala').value;
    const horaInicio = dialog.querySelector('#edit-hora-inicio').value;
    const fechaFin = dialog.querySelector('#edit-fecha-fin').value;
    
    const dias = [];
    ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'].forEach(day => {
      if (dialog.querySelector(`#edit-dia-${day}`).checked) dias.push(day);
    });
    
    if (!materia || !carrera || !salaId || !horaInicio || !fechaFin || dias.length === 0) {
      alert('Completa todos los campos requeridos');
      return;
    }
    
    updateSchedule(horarioId, userId, materia, carrera, salaId, dias, horaInicio, fechaFin);
    dialog.remove();
  });
}

// Actualizar horario recurrente (elimina anteriores y crea nuevas)
async function updateSchedule(horarioId, userId, materia, carrera, salaId, dias, horaInicio, fechaFin) {
  try {
    const user = auth.currentUser;
    if (!user) throw new Error('Usuario no autenticado');
    
    // Obtener información de la sala
    const salaDoc = await db.collection('detallesSala').doc(salaId).get();
    const salaData = salaDoc.exists ? salaDoc.data() : {};
    const roomName = salaData.nombre || salaData.name || 'Sala desconocida';
    
    // Calcular hora de fin (2 horas después)
    const [horaI, minI] = horaInicio.split(':').map(Number);
    const horaFin = ('0' + (horaI + 2)).slice(-2) + ':' + ('0' + minI).slice(-2);
    
    // 1. Eliminar todas las reservas anteriores del horario recurrente
    const oldReservations = await db.collection('reservas')
      .where('userId', '==', userId)
      .where('isRecurring', '==', true)
      .get();
    
    const batch1 = db.batch();
    oldReservations.docs.forEach(doc => {
      batch1.delete(doc.ref);
    });
    await batch1.commit();
    
    // 2. Actualizar horario recurrente
    await db.collection('horarios_recurrentes').doc(horarioId).update({
      roomId: salaId,
      roomName: roomName,
      materia: materia,
      carrera: carrera,
      dias: dias,
      horaInicio: horaInicio,
      horaFin: horaFin,
      fechaFin: fechaFin,
      activo: true
    });
    
    // 3. Generar nuevas reservas
    await generateRecurringReservations(user, salaId, roomName, horaI, minI, dias, fechaFin, materia, carrera);
    
    alert('✓ Horario actualizado exitosamente');
    loadRecurringSchedules(userId);
    loadDocenteReservations(userId);
  } catch (err) {
    alert('Error: ' + err.message);
    console.error(err);
  }
}
