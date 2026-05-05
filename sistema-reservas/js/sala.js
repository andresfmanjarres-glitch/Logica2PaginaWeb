(function(){
  function q(name) { const s = new URLSearchParams(window.location.search); return s.get(name); }
  const id = q('id');
  const root = document.getElementById('room-root');
  if (!id) { if (root) root.textContent = 'ID de sala no especificado.'; return; }

  async function init(){
    try{
      if (root) root.innerHTML = '<p>Cargando sala...</p>';
      const ds = await db.collection('detallesSala').doc(id).get();
      if (!ds.exists) { if (root) root.innerHTML = '<p>Sala no encontrada.</p>'; return; }
      const r = ds.data() || {};
      window.currentRoomData = r;
      render(r);
      initAuth();
    } catch(err){ console.error(err); if (root) root.innerHTML = '<p>Error cargando sala.</p>'; }
  }

  function render(r){
    if (!root) return;
    root.innerHTML = `
      <div class="detail-grid page-detail">
        <div class="detail-image">
          <img src="${r.imagenUrl || r.image || 'https://source.unsplash.com/800x600/?classroom'}" alt="${r.nombre||r.name}">
        </div>
        <div class="detail-body">
          <div style="background:linear-gradient(135deg, #f0fdf9 0%, #f5fbfa 100%); padding:20px; border-radius:12px; border-left:5px solid #10b981;">
            <h2 style="margin:0 0 12px 0; color:#0d7377; font-size:1.15rem; font-weight:600;">${r.nombre || r.name || ''}</h2>
            <p style="margin:8px 0; color:#555; font-size:0.9rem; line-height:1.5;">${r.descripcion || r.description || ''}</p>
            <div style="display:grid; grid-template-columns: 1fr; gap:10px; margin-top:14px; font-size:0.9rem; color:#333;">
              <div style="display:flex; align-items:center; gap:8px;"><span style="color:#10b981; font-weight:600;">👥</span> <strong>Capacidad:</strong> ${r.capacidad || r.capacity || 'N/A'} personas</div>
              <div style="display:flex; align-items:center; gap:8px;"><span style="color:#0d7377; font-weight:600;">🏢</span> <strong>Tipo:</strong> ${r.tipoSala || 'Sala'}</div>
              <div style="display:flex; align-items:center; gap:8px;"><span style="color:#f59e0b; font-weight:600;">📍</span> <strong>Piso:</strong> ${r.ubicacionpiso || r.piso || '-'}</div>
              <div style="display:flex; align-items:center; gap:8px;"><span style="color:#8b5cf6; font-weight:600;">🔢</span> <strong>Bloque:</strong> ${r.ubicacionbloque || r.bloque || '-'}</div>
            </div>
            <div style="margin-top:14px; padding-top:14px; border-top:2px solid rgba(16, 185, 129, 0.2); font-size:0.9rem; color:#333;">
              <div style="display:flex; align-items:center; gap:8px;"><span style="color:#0d7377; font-weight:600;">🕐</span> <strong>Horario:</strong> ${r.horario_apertura || '-'} → ${r.horario_cierre || '-'}</div>
            </div>
          </div>
          
          <div style="background:#fff; padding:16px; border-radius:12px; border:2px solid #e5e7eb;">
            <label style="font-weight:600; display:block; margin-bottom:10px; font-size:0.95rem; color:#0d7377;">📅 Selecciona día:</label>
            <input type="date" id="detail-date" style="width:100%; padding:10px; border:2px solid #d1d5db; border-radius:8px; font-size:0.95rem; color:#333; font-weight:500;" />
          </div>
        </div>
        
        <div style="background:linear-gradient(135deg, #f0fdf9 0%, #f5fbfa 100%); padding:20px; border-radius:12px; border:2px solid #10b981; border-left:5px solid #10b981; display:flex; flex-direction:column;">
          <h3 style="margin:0 0 16px 0; color:#0d7377; font-size:1.05rem; font-weight:600; display:flex; align-items:center; gap:8px;">📋 Disponibilidad</h3>
          <div id="detail-slots" style="flex:1; overflow-y:auto; max-height:420px;"></div>
        </div>
      </div>
      <div id="detail-materias" style="margin:20px; padding:20px; background:linear-gradient(135deg, #fdf3f8 0%, #faf5fb 100%); border-radius:12px; border-left:5px solid #d946ef;"></div>
    `;
    const dateInput = document.getElementById('detail-date');
    const today = new Date();
    if (dateInput) dateInput.value = today.toISOString().slice(0,10);
    loadSlotsForDate(dateInput.value, r);
    if (dateInput) dateInput.addEventListener('change', (e)=> loadSlotsForDate(e.target.value, r));
  }

  async function loadSlotsForDate(dateStr, room){
    const slotsRoot = document.getElementById('detail-slots');
    if (!dateStr) { if (slotsRoot) slotsRoot.innerHTML = '<p>Seleccione una fecha.</p>'; return; }
    if (slotsRoot) slotsRoot.innerHTML = '<p>Cargando disponibilidad...</p>';
    const opening = room.horario_apertura || room.horarioApertura || '06:00';
    const closing = room.horario_cierre || room.horarioCierre || '22:00';
    const [oh, om] = opening.split(':').map(Number);
    const [ch, cm] = closing.split(':').map(Number);
    const startDay = new Date(dateStr + 'T00:00:00');
    const endDay = new Date(dateStr + 'T23:59:59');
    try{
      // Simplificar consulta: buscar solo reservas de esta sala
      const snap = await db.collection('reservas')
        .where('roomId','==',id)
        .get();
      const reservas = [];
      snap.forEach(d=> {
        const data = d.data();
        const rs = data.start && data.start.toDate ? data.start.toDate() : new Date(data.start);
        // Filtrar por fecha (ejecutar el filtro de fechas en el cliente)
        if (rs >= startDay && rs <= endDay) {
          reservas.push({ id: d.id, ...data });
        }
      });
      
      // generar materias ficticias para mostrar en el calendario (demostración)
      const materias = generateMockMaterias(id, dateStr);
      
      // Generar slots de 2 horas (no 1 hora)
      const slots = [];
      let cur = new Date(dateStr + 'T' + (('0'+oh).slice(-2)) + ':00:00');
      const endLimit = new Date(dateStr + 'T' + (('0'+ch).slice(-2)) + ':00:00');
      while(cur < endLimit){
        const slotStart = new Date(cur);
        const slotEnd = new Date(cur); 
        slotEnd.setHours(slotEnd.getHours()+2); // 2 horas en lugar de 1
        
        // primero buscar reservas oficiales
        let occ = reservas.find(rsv => {
          const rs = rsv.start && rsv.start.toDate ? rsv.start.toDate() : new Date(rsv.start);
          const re = rsv.end && rsv.end.toDate ? rsv.end.toDate() : new Date(rsv.end);
          return rs < slotEnd && re > slotStart;
        });
        // si no hay reserva, verificar si hay una materia (clase) en ese bloque
        if (!occ) {
          const m = materias.find(mv => mv.start < slotEnd && mv.end > slotStart);
          if (m) occ = { class: true, title: m.title, teacher: m.teacher, start: m.start, end: m.end };
        }
        slots.push({ start: new Date(slotStart), end: new Date(slotEnd), occupied: !!occ, reservation: occ || null });
        cur.setHours(cur.getHours()+2); // incremento de 2 horas
      }
      
      // render - Grid/Casillas en VERTICAL (como la imagen 1)
      if (slotsRoot) slotsRoot.innerHTML = '';
      
      // Contenedor principal
      const mainContainer = document.createElement('div');
      mainContainer.style.marginTop = '12px';
      
      // Contenedor del grid en vertical
      const grid = document.createElement('div');
      grid.style.display = 'flex';
      grid.style.flexDirection = 'column';
      grid.style.gap = '12px';
      
      slots.forEach(s => {
        const card = document.createElement('div');
        card.style.padding = '14px';
        card.style.borderRadius = '10px';
        card.style.borderLeft = '5px solid';
        card.style.display = 'flex';
        card.style.justifyContent = 'space-between';
        card.style.alignItems = 'center';
        card.style.boxShadow = '0 3px 10px rgba(0,0,0,0.08)';
        card.style.transition = 'all 0.3s ease';
        card.style.border = '1px solid';
        
        const timeStr = s.start.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) 
          + ' - ' + s.end.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
        
        // Left side: info
        const leftContainer = document.createElement('div');
        leftContainer.style.flex = '1';
        
        // Time header
        const timeHeader = document.createElement('div');
        timeHeader.style.fontSize = '0.85rem';
        timeHeader.style.fontWeight = '600';
        timeHeader.style.color = '#6b7280';
        timeHeader.style.marginBottom = '6px';
        timeHeader.textContent = timeStr;
        leftContainer.appendChild(timeHeader);
        
        // Sala info
        const roomInfo = document.createElement('div');
        roomInfo.style.fontSize = '1rem';
        roomInfo.style.fontWeight = '700';
        roomInfo.style.marginBottom = '4px';
        
        // Details
        const details = document.createElement('div');
        details.style.fontSize = '0.85rem';
        details.style.marginTop = '4px';
        
        if (s.occupied) {
          const rsv = s.reservation;
          if (rsv && rsv.class) {
            // Clase/Docente - Magenta
            card.style.background = 'linear-gradient(135deg, #fdf2f8 0%, #fae8ff 100%)';
            card.style.borderLeftColor = '#d946ef';
            card.style.borderColor = '#e879f9';
            roomInfo.innerHTML = `<div style="color:#9d174d;">Sala 2</div>`;
            details.innerHTML = `
              <div style="color:#be185d; margin:2px 0; font-weight:500;">📕 <strong>${rsv.title}</strong></div>
              <div style="color:#be185d; margin:2px 0;">👨‍🏫 ${rsv.teacher}</div>
            `;
          } else {
            // Estudiante - Amarillo
            card.style.background = 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)';
            card.style.borderLeftColor = '#f59e0b';
            card.style.borderColor = '#fcd34d';
            roomInfo.innerHTML = `<div style="color:#b45309;">Sala 2</div>`;
            const who = rsv.userName || rsv.userEmail || rsv.userId || 'Usuario';
            details.innerHTML = `
              <div style="color:#d97706; margin:2px 0; font-weight:500;">📌 <strong>Reservado</strong></div>
              <div style="color:#d97706; margin:2px 0;">👤 ${who}</div>
            `;
          }
        } else {
          // Disponible - Verde
          card.style.background = 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)';
          card.style.borderLeftColor = '#10b981';
          card.style.borderColor = '#86efac';
          roomInfo.innerHTML = `<div style="color:#059669; font-weight:700;">✓ Sala 2</div>`;
          details.innerHTML = `<div style="color:#059669; margin:2px 0; font-weight:500;">✓ Disponible</div>`;
        }
        
        leftContainer.appendChild(roomInfo);
        leftContainer.appendChild(details);
        
        // Right side: button or status
        const rightContainer = document.createElement('div');
        rightContainer.style.marginLeft = '12px';
        
        if (!s.occupied) {
          const btn = document.createElement('button');
          btn.textContent = 'Reservar';
          btn.style.padding = '8px 16px';
          btn.style.background = 'linear-gradient(135deg, #10b981 0%, #059669 100%)';
          btn.style.color = '#fff';
          btn.style.border = 'none';
          btn.style.borderRadius = '8px';
          btn.style.cursor = 'pointer';
          btn.style.fontWeight = '700';
          btn.style.fontSize = '0.9rem';
          btn.style.transition = 'all 0.3s ease';
          btn.style.boxShadow = '0 4px 12px rgba(16, 185, 129, 0.3)';
          const startISO = toLocalDatetimeString(s.start);
          const endISO = toLocalDatetimeString(s.end);
          btn.addEventListener('click', () => {
            openReserveDialog(id, room.nombre || room.name, startISO, endISO);
          });
          btn.addEventListener('mouseover', () => {
            btn.style.boxShadow = '0 6px 16px rgba(16, 185, 129, 0.4)';
            btn.style.transform = 'translateY(-2px)';
          });
          btn.addEventListener('mouseout', () => {
            btn.style.boxShadow = '0 4px 12px rgba(16, 185, 129, 0.3)';
            btn.style.transform = 'translateY(0)';
          });
          rightContainer.appendChild(btn);
        } else {
          const badge = document.createElement('div');
          badge.style.padding = '6px 14px';
          badge.style.borderRadius = '8px';
          badge.style.fontSize = '0.8rem';
          badge.style.fontWeight = '700';
          badge.style.color = '#fff';
          badge.style.boxShadow = '0 2px 8px rgba(0,0,0,0.15)';
          const rsv = s.reservation;
          if (rsv && rsv.class) {
            badge.style.background = 'linear-gradient(135deg, #d946ef 0%, #be185d 100%)';
            badge.textContent = 'CLASE';
          } else {
            badge.style.background = 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)';
            badge.textContent = 'OCUPADO';
          }
          rightContainer.appendChild(badge);
        }
        
        card.appendChild(leftContainer);
        card.appendChild(rightContainer);
        grid.appendChild(card);
      });
      
      mainContainer.appendChild(grid);
      if (slotsRoot) slotsRoot.appendChild(mainContainer);
      
      // mostrar listado de materias del día como panel de detalles
      const matRoot = document.getElementById('detail-materias');
      if (matRoot) {
        matRoot.innerHTML = '';
        if (materias && materias.length) {
          const header = document.createElement('h3');
          header.textContent = '📚 Clases programadas para ' + new Date(dateStr).toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
          header.style.margin = '0 0 12px 0';
          header.style.color = '#d946ef';
          header.style.fontSize = '1rem';
          matRoot.appendChild(header);
          
          const ml = document.createElement('div');
          ml.style.display = 'grid';
          ml.style.gap = '10px';
          materias.forEach(m => {
            const item = document.createElement('div');
            item.style.padding = '12px';
            item.style.background = '#fdf2f8';
            item.style.borderLeft = '4px solid #d946ef';
            item.style.borderRadius = '6px';
            item.innerHTML = `
              <div style="font-weight:600; color:#9d174d; margin-bottom:4px;">📕 ${m.title}</div>
              <div style="font-size:0.85rem; color:#be185d;">👨‍🏫 Docente: ${m.teacher}</div>
              <div style="font-size:0.85rem; color:#be185d; margin-top:4px;">⏰ ${m.start.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})} - ${m.end.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</div>
            `;
            ml.appendChild(item);
          });
          matRoot.appendChild(ml);
        }
      }
    } catch(err){ console.error('Error cargando reservas', err); if (slotsRoot) slotsRoot.innerHTML = '<p>Error cargando disponibilidad.</p>'; }
  }

  // Genera materias ficticias para la sala en una fecha dada (demostración)
  // Ahora con slots de 2 horas
  function generateMockMaterias(roomId, dateStr) {
    const subjects = ['Matemáticas', 'Programación', 'Estructuras', 'Física', 'Bases de Datos', 'Algoritmos', 'Redes'];
    const teachers = ['Dr. López', 'Ing. Ramírez', 'Prof. Gómez', 'Dra. Martínez', 'Ing. Fernández'];
    const date = new Date(dateStr + 'T00:00:00');
    const day = date.getDay(); // 0 domingo .. 6 sábado
    const materias = [];
    if (day === 0 || day === 6) return materias; // fines de semana sin clases
    // determinista simple: seed from roomId and date
    let seed = 0; for (let i=0;i<roomId.length;i++) seed += roomId.charCodeAt(i);
    seed += dateStr.split('-').join('') * 1 || 0;
    // horarios comunes de clase (bloques de 2 horas)
    const slots = [ {s:'08:00', e:'10:00'}, {s:'10:00', e:'12:00'}, {s:'14:00', e:'16:00'} ];
    for (let i=0;i<slots.length;i++){
      const sub = subjects[(seed + i) % subjects.length];
      const prof = teachers[(seed + i) % teachers.length];
      const st = new Date(dateStr + 'T' + slots[i].s + ':00');
      const en = new Date(dateStr + 'T' + slots[i].e + ':00');
      materias.push({ title: sub, teacher: prof, start: st, end: en });
    }
    return materias;
  }

  function toLocalDatetimeString(d){
    const pad = (n) => (n<10?'0'+n:n);
    const yyyy = d.getFullYear(); const mm = pad(d.getMonth()+1); const dd = pad(d.getDate());
    const hh = pad(d.getHours()); const min = pad(d.getMinutes());
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
  }

  function openReserveDialog(roomId, roomName, presetStart, presetEnd){
    const dialog = document.createElement('div'); dialog.className = 'modal';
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
      const start = dialog.querySelector('#res-start').value; const end = dialog.querySelector('#res-end').value; const motivo = dialog.querySelector('#res-motivo').value.trim();
      if (!start || !end) { alert('Seleccione fecha inicio y fin'); return; }
      if (!motivo) { alert('Debe escribir el motivo de la reserva'); return; }
      try { await createReservation(roomId, roomName, start, end, motivo); alert('Solicitud enviada. Recibirás notificación por correo.'); dialog.remove(); const dateEl = document.getElementById('detail-date'); if (dateEl) loadSlotsForDate(dateEl.value, window.currentRoomData || {}); } catch(err) { alert(err.message); }
    });
  }

  async function createReservation(roomId, roomName, startStr, endStr, motivo){
    const user = auth.currentUser; if (!user) throw new Error('Usuario no autenticado. Inicia sesión para reservar.');
    const userDoc = await db.collection('usuarios').doc(user.uid).get();
    const udata = userDoc.exists ? (userDoc.data()||{}) : {};
    const role = udata.role || (Array.isArray(udata.roles) ? udata.roles[0] : null) || 'estudiante';
    const userName = udata.nombre || udata.name || user.email;
    const priority = role === 'docente' ? 2 : 1;
    const start = new Date(startStr); const end = new Date(endStr);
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

  function initAuth(){
    auth.onAuthStateChanged((user)=>{
      const info = document.getElementById('user-info');
      if (user){ const userName = (window.currentUser && window.currentUser.profile && (window.currentUser.profile.nombre || window.currentUser.profile.name)) || user.email; if (info) info.textContent = `${userName}`; }
      else { if (info) info.textContent = ''; }
      const logoutBtn = document.getElementById('logout-btn'); if (logoutBtn) logoutBtn.onclick = async () => { try { await auth.signOut(); window.location.href='index.html'; } catch(e){} };
    });
  }

  window.currentRoomData = null;
  init();
})();
