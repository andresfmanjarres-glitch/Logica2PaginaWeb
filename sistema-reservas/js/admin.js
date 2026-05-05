// admin.js - lista reservas pendientes y acciones

auth.onAuthStateChanged(async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }
  const udoc = await db.collection('usuarios').doc(user.uid).get();
  const udata = udoc.exists ? (udoc.data() || {}) : {};
  // Validar rol admin: puede estar en `role` o en `roles` (array)
  let isAdmin = false;
  if (udata.role === 'admin') isAdmin = true;
  if (!isAdmin && Array.isArray(udata.roles) && udata.roles.includes('admin')) isAdmin = true;
  if (!isAdmin) {
    alert('Acceso denegado: se requiere rol admin');
    try { await auth.signOut(); } catch (e) { /* ignore */ }
    window.location.href = 'index.html';
    return;
  }
  const displayName = udata.nombre || udata.name || user.email;
  const adminEl = document.getElementById('admin-user');
  const userEl = document.getElementById('user-info');
  if (adminEl) adminEl.textContent = `${displayName} (admin)`;
  if (userEl) userEl.textContent = `${displayName} (admin)`;

  // Cargar interfaz de gestión de salas para admin
  loadRoomsAdmin();

  // Hook para crear sala desde el formulario
  const createForm = document.getElementById('create-room-form');
  if (createForm) {
    // preview image + drag & drop
    const imageInput = document.getElementById('room-image-file');
    const imagePreview = document.getElementById('room-image-preview');
    const dropzone = document.getElementById('image-dropzone');
    let droppedFile = null;
    function showPreviewFile(f) {
      if (!imagePreview) return;
      imagePreview.src = URL.createObjectURL(f);
      imagePreview.style.display = 'block';
    }
    if (imageInput) {
      imageInput.addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        droppedFile = f || null;
        if (f) showPreviewFile(f);
        else { imagePreview.src=''; imagePreview.style.display='none'; }
      });
    }
    if (dropzone) {
      ['dragenter','dragover'].forEach(ev => dropzone.addEventListener(ev, (e)=>{ e.preventDefault(); dropzone.classList.add('drag-over'); }));
      ['dragleave','drop'].forEach(ev => dropzone.addEventListener(ev, (e)=>{ e.preventDefault(); dropzone.classList.remove('drag-over'); }));
      dropzone.addEventListener('drop', (e) => {
        const f = (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) || null;
        if (f) {
          droppedFile = f;
          showPreviewFile(f);
        }
      });
      // click to open file picker
      dropzone.addEventListener('click', () => imageInput && imageInput.click());
    }

    createForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = createForm.querySelector('button[type="submit"]');
      const statusEl = document.getElementById('create-status');
      const setStatus = (m) => { try { console.log('create-status:', m); if (statusEl) statusEl.textContent = m; } catch (e) { console.log(m); } };
      if (submitBtn) submitBtn.disabled = true;
      setStatus('Iniciando creación...');
      const name = document.getElementById('room-name').value.trim();
      const description = document.getElementById('room-desc').value.trim();
      const capacity = parseInt(document.getElementById('room-capacity').value) || 0;
      const piso = document.getElementById('room-piso').value.trim();
      const bloque = document.getElementById('room-bloque').value.trim();
      const estado = document.getElementById('room-estado').value;
      const opening = document.getElementById('room-opening').value;
      const closing = document.getElementById('room-closing').value;
      const sede = document.getElementById('room-sede').value;
      const tipo = document.getElementById('room-tipo') ? document.getElementById('room-tipo').value : '';
      // Validaciones: todos los campos obligatorios según requerimiento
      if (!name) { alert('Nombre requerido'); if (submitBtn) submitBtn.disabled = false; return; }
      if (!description) { alert('Descripción requerida'); if (submitBtn) submitBtn.disabled = false; return; }
      if (!capacity || capacity <= 0) { alert('Capacidad debe ser mayor que 0'); if (submitBtn) submitBtn.disabled = false; return; }
      if (!piso) { alert('Piso es obligatorio'); if (submitBtn) submitBtn.disabled = false; return; }
      if (!estado) { alert('Estado es obligatorio'); if (submitBtn) submitBtn.disabled = false; return; }
      if (!opening) { alert('Horario de apertura requerido'); if (submitBtn) submitBtn.disabled = false; return; }
      if (!closing) { alert('Horario de cierre requerido'); if (submitBtn) submitBtn.disabled = false; return; }
      if (!sede) { alert('Sede es obligatoria'); if (submitBtn) submitBtn.disabled = false; return; }
      if (!tipo) { alert('Tipo de sala es obligatorio'); if (submitBtn) submitBtn.disabled = false; return; }
      // validar horarios si ambos están presentes
      if (opening && closing) {
        const [oh, om] = opening.split(':').map(Number);
        const [ch, cm] = closing.split(':').map(Number);
        if (oh > ch || (oh === ch && om >= cm)) { alert('Horario apertura debe ser anterior al cierre'); if (submitBtn) submitBtn.disabled = false; return; }
      }
      try {
        console.log('Creando sala (inicio):', { name, description, capacity, piso, bloque, estado, opening, closing, sede, tipo });
        setStatus('Verificando si el nombre ya existe...');
        // Validar duplicados por nombre (case-insensitive usando campo nombre_lower cuando exista)
        const nameLower = name.toLowerCase();
        let duplicate = false;
        try {
          const q1 = await db.collection('detallesSala').where('nombre','==', name).limit(1).get();
          if (!q1.empty) duplicate = true;
          if (!duplicate) {
            const q2 = await db.collection('detallesSala').where('nombre_lower','==', nameLower).limit(1).get();
            if (!q2.empty) duplicate = true;
          }
        } catch (qerr) {
          console.warn('Error verificando duplicados (se intentará crear de todas formas):', qerr);
        }
        if (duplicate) { alert('Ya existe una sala con ese nombre. Use otro nombre.'); if (submitBtn) submitBtn.disabled = false; return; }

        // Crear documento primero (sin imagen) para asegurar que exista registro aun si la subida falla
        const tags = [sede];
        setStatus('Creando documento de sala (sin imagen)...');
        const docRef = await db.collection('detallesSala').add({
          nombre: name,
          nombre_lower: nameLower,
          descripcion: description,
          capacidad: capacity || 0,
          imagenUrl: '',
          tags,
          etiqueta: sede || '',
          sede: sede || '',
          ubicacionbloque: bloque || '',
          ubicacionpiso: piso || '',
          estado: estado || 'disponible',
          horario_apertura: opening || null,
          horario_cierre: closing || null,
          tipoSala: tipo || '',
          activo: false, // pendiente por activar
          destacado: false,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        // Intentar subir imagen y actualizar documento, pero no fallar si la subida falla
        const fileFromInput = (document.getElementById('room-image-file') && document.getElementById('room-image-file').files && document.getElementById('room-image-file').files[0]) || null;
        const file = droppedFile || fileFromInput;
        if (file) {
          try {
            setStatus('Subiendo imagen...');
            const storageRef = firebase.storage().ref();
            const path = `salas/${Date.now()}_${file.name.replace(/\s+/g,'_')}`;
            const uploadSnap = await storageRef.child(path).put(file);
            const imageUrl = await uploadSnap.ref.getDownloadURL();
            await docRef.update({ imagenUrl: imageUrl });
            setStatus('Imagen subida y sala actualizada');
          } catch (upErr) {
            console.warn('Error subiendo imagen (la sala sigue creada sin imagen):', upErr);
            setStatus('Error subiendo imagen — la sala fue creada sin imagen');
          }
        } else {
          setStatus('No se seleccionó imagen — la sala fue creada sin imagen');
        }

        setStatus('Sala creada: ' + (docRef && docRef.id ? docRef.id : 'OK'));
        alert('Sala creada en estado pendiente. Actívala cuando esté validada.');
        // limpiar formulario y preview
        createForm.reset();
        if (imagePreview) { imagePreview.src=''; imagePreview.style.display='none'; }
        // refrescar lista y asegurar que la galería muestre la nueva sala
        await loadRoomsAdmin();
        // opcional: desplazar la vista hacia la galería
        const gallery = document.getElementById('rooms-gallery'); if (gallery) gallery.scrollIntoView({ behavior: 'smooth' });
      } catch (err) { console.error('Error creando sala', err); alert(err.message); }
      finally { if (submitBtn) submitBtn.disabled = false; }
    });
  }

  // Escuchar SOLO reservas pendientes
  db.collection('reservas').orderBy('createdAt','desc').limit(100).onSnapshot(snapshot => {
    const container = document.getElementById('pending-list');
    container.innerHTML = '';
    let hasPending = false;
    
    snapshot.forEach(doc => {
      const r = doc.data();
      const status = r.status || 'pendiente';
      
      // Solo mostrar las pendientes
      if (status !== 'pendiente') return;
      
      hasPending = true;
      const startDate = r.start.toDate();
      const endDate = r.end.toDate();
      const isPending = true;
      const isApproved = false;
      const isRejected = false;
      const isConfirmed = false;
      
      // Determinar color según estado
      let statusColor = '#fbbf24'; // amarillo (pendiente)
      let statusBgColor = '#fef3c7';
      if (isApproved) { statusColor = '#10b981'; statusBgColor = '#d1fae5'; }
      if (isRejected) { statusColor = '#ef4444'; statusBgColor = '#fee2e2'; }
      if (isConfirmed) { statusColor = '#8b5cf6'; statusBgColor = '#f3e8ff'; } // púrpura para horarios fijos
      
      const el = document.createElement('div');
      el.className = 'pending-card';
      el.style.cssText = `
        border-left: 5px solid ${statusColor};
        background: linear-gradient(135deg, ${statusBgColor} 0%, #fff 100%);
      `;
      
      const motivo = r.motivo || r.razon || 'Sin motivo especificado';
      const rol = r.role || 'estudiante';
      const rolBadge = rol === 'docente' ? '👨‍🏫' : '👨‍🎓';
      const priority = r.priority || 1;
      
      el.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr auto;gap:12px;margin-bottom:12px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
              <span style="font-size:1.2rem;">${rolBadge}</span>
              <strong style="color:#234b3a;font-size:1rem;">${r.roomName}</strong>
              <span style="background:${statusColor};color:white;padding:2px 8px;border-radius:12px;font-size:0.75rem;font-weight:600;">${status.toUpperCase()}</span>
            </div>
            <div style="font-size:0.85rem;color:#666;margin-bottom:6px;">
              <strong>Usuario:</strong> ${r.userName || r.userEmail}
            </div>
            <div style="font-size:0.85rem;color:#666;margin-bottom:6px;">
              <strong>📅 Horario:</strong> ${startDate.toLocaleDateString()} ${startDate.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} - ${endDate.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
            </div>
            ${r.subject ? `<div style="font-size:0.85rem;color:#666;margin-bottom:6px;"><strong>📚 Materia:</strong> ${r.subject}</div>` : ''}
            ${r.career ? `<div style="font-size:0.85rem;color:#666;margin-bottom:6px;"><strong>🎓 Carrera:</strong> ${r.career}</div>` : ''}
            ${motivo && !isConfirmed ? `
              <div style="font-size:0.85rem;color:#555;margin-bottom:8px;background:#f0f0f0;padding:6px 8px;border-radius:4px;border-left:3px solid ${statusColor};">
                <strong>📝 Motivo:</strong> ${motivo.length > 80 ? motivo.substring(0,80)+'...' : motivo}
              </div>
            ` : ''}
            ${isConfirmed ? `
              <div style="font-size:0.8rem;color:#8b5cf6;font-weight:600;">🔒 Horario fijo - Sin acciones pendientes</div>
            ` : `
              <div style="font-size:0.8rem;color:#999;">
                Prioridad: <strong>${priority === 2 ? '🔴 Docente' : '🟢 Estudiante'}</strong>
              </div>
            `}
          </div>
          <div style="text-align:right;display:flex;flex-direction:column;gap:8px;min-width:100px;">
            ${isPending ? `
              <button class="btn approve-btn" data-id="${doc.id}" style="background:#10b981;color:white;padding:8px 10px;border:none;border-radius:6px;cursor:pointer;font-size:0.85rem;font-weight:600;">✓ Aprobar</button>
              <button class="btn reject-btn" data-id="${doc.id}" style="background:#ef4444;color:white;padding:8px 10px;border:none;border-radius:6px;cursor:pointer;font-size:0.85rem;font-weight:600;">✗ Rechazar</button>
              <button class="btn view-btn" data-id="${doc.id}" style="background:#6b7280;color:white;padding:8px 10px;border:none;border-radius:6px;cursor:pointer;font-size:0.85rem;font-weight:600;">👁️ Ver</button>
            ` : !isConfirmed ? `
              <button class="btn view-btn" data-id="${doc.id}" style="background:#6b7280;color:white;padding:8px 10px;border:none;border-radius:6px;cursor:pointer;font-size:0.85rem;font-weight:600;">Ver</button>
            ` : ''}
          </div>
        </div>
      `;
      
      // Agregar eventos a botones de aprobar y rechazar
      const approveBtn = el.querySelector('.approve-btn');
      const rejectBtn = el.querySelector('.reject-btn');
      const viewBtn = el.querySelector('.view-btn');
      
      if (approveBtn) approveBtn.addEventListener('click', () => handleAction(doc.id, 'aprobado'));
      if (rejectBtn) rejectBtn.addEventListener('click', () => handleAction(doc.id, 'rechazado'));
      if (viewBtn) viewBtn.addEventListener('click', () => showReservationDetail(doc.id, r));
      
      container.appendChild(el);
    });
    
    if (!hasPending && container.children.length === 0) {
      container.innerHTML = '<p style="color:#999;text-align:center;padding:24px;">No hay reservas pendientes en este momento.</p>';
    }
  });
});

// Mostrar detalles de una reserva
function showReservationDetail(reservaId, reserva) {
  const dialog = document.createElement('div');
  dialog.id = 'reservation-detail-modal';
  dialog.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 2000;
  `;
  
  const startDate = reserva.start.toDate();
  const endDate = reserva.end.toDate();
  const motivo = reserva.motivo || reserva.razon || 'Sin motivo especificado';
  const status = reserva.status || 'pendiente';
  
  let statusColor = '#fbbf24';
  if (status === 'aprobado') statusColor = '#10b981';
  if (status === 'rechazado') statusColor = '#ef4444';
  if (status === 'confirmada') statusColor = '#8b5cf6';
  
  const content = document.createElement('div');
  content.style.cssText = `
    background: white;
    border-radius: 12px;
    padding: 24px;
    max-width: 500px;
    width: 90%;
    max-height: 80vh;
    overflow-y: auto;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
    border-left: 5px solid ${statusColor};
  `;
  
  content.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h2 style="margin:0;color:#234b3a;font-size:1.3rem;">Detalles de Reserva</h2>
      <button id="close-modal-btn" style="background:none;border:none;font-size:1.5rem;cursor:pointer;color:#999;">×</button>
    </div>
    
    <div style="display:grid;gap:12px;margin-bottom:16px;">
      <div style="padding:12px;background:#f5f5f5;border-radius:8px;">
        <strong style="color:#234b3a;font-size:0.95rem;">🏛️ Sala</strong><br>
        <span style="font-size:1.05rem;color:#333;">${reserva.roomName}</span>
      </div>
      
      <div style="padding:12px;background:#f5f5f5;border-radius:8px;">
        <strong style="color:#234b3a;font-size:0.95rem;">👤 Usuario</strong><br>
        <span style="font-size:0.95rem;color:#666;">${reserva.userName || reserva.userEmail}</span>
      </div>
      
      <div style="padding:12px;background:#f5f5f5;border-radius:8px;">
        <strong style="color:#234b3a;font-size:0.95rem;">📅 Fecha</strong><br>
        <span style="font-size:0.95rem;color:#666;">${startDate.toLocaleDateString('es-CO', {weekday:'long', year:'numeric', month:'long', day:'numeric'})}</span>
      </div>
      
      <div style="padding:12px;background:#f5f5f5;border-radius:8px;">
        <strong style="color:#234b3a;font-size:0.95rem;">🕐 Horario</strong><br>
        <span style="font-size:0.95rem;color:#666;">
          ${startDate.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} - ${endDate.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
        </span>
      </div>
      
      ${reserva.subject ? `
        <div style="padding:12px;background:#f5f5f5;border-radius:8px;">
          <strong style="color:#234b3a;font-size:0.95rem;">📚 Materia</strong><br>
          <span style="font-size:0.95rem;color:#666;">${reserva.subject}</span>
        </div>
      ` : ''}
      
      ${reserva.career ? `
        <div style="padding:12px;background:#f5f5f5;border-radius:8px;">
          <strong style="color:#234b3a;font-size:0.95rem;">🎓 Carrera</strong><br>
          <span style="font-size:0.95rem;color:#666;">${reserva.career}</span>
        </div>
      ` : ''}
      
      <div style="padding:12px;background:#fff3cd;border-radius:8px;border-left:4px solid #ffc107;">
        <strong style="color:#856404;font-size:0.95rem;">📝 Motivo Detallado</strong><br>
        <p style="margin:8px 0 0 0;color:#666;font-size:0.95rem;line-height:1.5;">${motivo}</p>
      </div>
      
      <div style="padding:12px;background:#f5f5f5;border-radius:8px;">
        <strong style="color:#234b3a;font-size:0.95rem;">🏷️ Estado</strong><br>
        <span style="background:${statusColor};color:white;padding:4px 10px;border-radius:6px;font-weight:600;font-size:0.85rem;text-transform:uppercase;">${status}</span>
      </div>
    </div>
    
    <div style="text-align:center;padding-top:12px;border-top:1px solid #eee;">
      <button id="close-modal-footer-btn" style="padding:10px 20px;background:#6b7280;color:white;border:none;border-radius:6px;cursor:pointer;font-weight:600;">Cerrar</button>
    </div>
  `;
  
  dialog.appendChild(content);
  document.body.appendChild(dialog);
  
  // Agregar eventos de cierre
  const closeBtn = content.querySelector('#close-modal-btn');
  const closeBtnFooter = content.querySelector('#close-modal-footer-btn');
  
  const closeModal = () => {
    dialog.style.display = 'none';
    setTimeout(() => dialog.remove(), 300);
  };
  
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (closeBtnFooter) closeBtnFooter.addEventListener('click', closeModal);
  
  // Cerrar al hacer click en el fondo gris
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      closeModal();
    }
  });
}

// Cargar salas para administración (lista con acciones)
async function loadRoomsAdmin() {
  const container = document.getElementById('rooms-admin-list');
  if (!container) return;
  container.innerHTML = '<p>Cargando salas...</p>';
  try {
    const snap = await db.collection('detallesSala').orderBy('createdAt','desc').get();
    console.log('loadRoomsAdmin: salas encontradas =', snap.size);
    container.innerHTML = '';
    // gallery data
    const gallery = document.getElementById('rooms-gallery');
    if (gallery) gallery.innerHTML = '';
    // fill table
    const tableBody = document.querySelector('#rooms-table tbody'); if (tableBody) tableBody.innerHTML = '';
    snap.forEach(doc => {
      const r = doc.data();
      const el = document.createElement('div');
      el.className = 'admin-room-item';
      el.innerHTML = `
        <div class="admin-room-row">
          <img src="${r.imagenUrl || r.image || 'https://source.unsplash.com/320x200/?classroom'}" alt="${r.nombre || r.name}" class="admin-room-thumb" />
          <div class="admin-room-meta">
            <strong>${r.nombre || r.name}</strong> <small>(${r.sede || r.etiqueta || ''})</small>
            <div>${r.descripcion || r.description || ''}</div>
            <div>Capacidad: ${r.capacidad || r.capacity || 'N/A'}</div>
            <div>Tipo: ${(r.tipoSala || '')}</div>
            <div>Etiquetas: ${(r.tags && r.tags.join(', ')) || (r.etiqueta||'')}</div>
            <div>Estado: <strong>${(r.activo || r.active) ? 'activo' : 'pendiente'}</strong> · Destacado: <strong>${(r.destacado || r.featured) ? 'sí' : 'no'}</strong></div>
          </div>
          <div class="admin-room-actions">
            <button class="btn" data-id="${doc.id}" data-action="toggle-active">${(r.activo || r.active) ? 'Desactivar' : 'Activar'}</button>
            <button class="btn" data-id="${doc.id}" data-action="toggle-featured">${(r.destacado || r.featured) ? 'Quitar destacado' : 'Destacar'}</button>
            <button class="btn danger" data-id="${doc.id}" data-action="delete">Eliminar</button>
          </div>
        </div>
      `;
      // attach listeners
      el.querySelectorAll('button[data-action]').forEach(btn => {
        btn.addEventListener('click', async (ev) => {
          const id = btn.dataset.id;
          const action = btn.dataset.action;
          if (action === 'toggle-active') {
            try {
              await toggleActive(id);
              loadRoomsAdmin();
            } catch (err) { alert(err.message); }
          } else if (action === 'toggle-featured') {
            try { await toggleFeatured(id); loadRoomsAdmin(); } catch (err) { alert(err.message); }
          } else if (action === 'delete') {
            if (!confirm('Eliminar sala? esta acción no se puede deshacer')) return;
            try { await deleteRoom(id); loadRoomsAdmin(); } catch (err) { alert(err.message); }
          }
        });
      });
      container.appendChild(el);
      // append to table if exists
      if (tableBody) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><img src="${r.imagenUrl || r.image || 'https://source.unsplash.com/160x120/?classroom'}" /></td><td>${r.nombre||r.name||''}</td><td>${r.sede||r.etiqueta||''}</td><td>${r.capacidad||''}</td><td>${r.ubicacionpiso||''}</td><td>${(r.activo?'<span class="badge">Activo</span>':'<span class="badge">Pendiente</span>')}</td><td><button class="btn" data-id="${doc.id}" data-action="toggle-active">Editar</button> <button class="btn ghost" data-id="${doc.id}" data-action="delete">Eliminar</button></td>`;
        tableBody.appendChild(tr);
      }
    });
    // render gallery cards (simple grid)
    if (gallery) {
      snap.forEach(doc => {
        const r = doc.data();
        const card = document.createElement('div');
        card.className = 'room-card';
        const isActive = (r.activo || r.active);
        const statusClass = r.estado === 'ocupado' ? 'occupied' : (isActive ? 'available' : 'pending');
        const statusLabel = r.estado ? (r.estado.charAt(0).toUpperCase()+r.estado.slice(1)) : (isActive ? 'Disponible' : 'Pendiente');
        card.innerHTML = `
          <img src="${r.imagenUrl || r.image || 'https://source.unsplash.com/400x300/?classroom'}" alt="${r.nombre || r.name}">
          <h4>${r.nombre || r.name}</h4>
          <div class="card-meta-row"><span class="type-label">${r.tipoSala || ''}</span><span class="room-badge ${statusClass}">${statusLabel}</span></div>
          <p class="room-meta">${r.tipoSala || r.sede || (r.tags && r.tags.join(', ')) || ''}</p>
        `;
        // al hacer click en la tarjeta abrir modal de detalle/edición para admin
        card.style.cursor = 'pointer';
        card.addEventListener('click', () => showRoomAdminDetail(doc.id));
        gallery.appendChild(card);
      });
    }
  } catch (err) { console.error(err); container.innerHTML = '<p>Error cargando salas</p>'; }
}

async function toggleActive(id) {
  const ref = db.collection('detallesSala').doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new Error('Sala no encontrada');
  const data = snap.data() || {};
  const current = data.activo || data.active || false;
  await ref.update({ activo: !current, active: !current });
}

async function toggleFeatured(id) {
  const ref = db.collection('detallesSala').doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new Error('Sala no encontrada');
  const data = snap.data() || {};
  const current = data.destacado || data.featured || false;
  await ref.update({ destacado: !current, featured: !current });
}

async function deleteRoom(id) {
  await db.collection('detallesSala').doc(id).delete();
}

async function handleAction(id, newStatus) {
  try {
    await db.collection('reservas').doc(id).update({ status: newStatus, handledAt: firebase.firestore.FieldValue.serverTimestamp() });
    alert('Estado actualizado: ' + newStatus);
  } catch (err) { alert(err.message); }
}

// Mostrar modal con detalles de sala para administración (editar, activar, eliminar)
async function showRoomAdminDetail(id) {
  // preferir panel lateral si existe
  const panel = document.getElementById('room-detail-panel');
  const modalRoot = document.getElementById('room-detail-modal');
  const host = panel || modalRoot;
  if (!host) return;
  try {
    const snap = await db.collection('detallesSala').doc(id).get();
    if (!snap.exists) { alert('Sala no encontrada'); if (panel) panel.style.display = 'none'; return; }
    const r = snap.data() || {};
    if (panel) {
      // create backdrop
      let backdrop = document.getElementById('modal-backdrop');
      if (!backdrop) {
        backdrop = document.createElement('div'); backdrop.id = 'modal-backdrop'; document.body.appendChild(backdrop);
      }
      setTimeout(()=>backdrop.classList.add('show'),10);
      panel.style.display = 'block';
      panel.classList.add('open');
      panel.setAttribute('aria-hidden','false');
      panel.innerHTML = `
        <button class="close-panel" aria-label="Cerrar">×</button>
        <div class="detail-grid">
          <div class="detail-image"><img id="admin-detail-image" src="${r.imagenUrl || r.image || 'https://source.unsplash.com/800x600/?classroom'}" alt="${r.nombre || r.name}"></div>
          <div class="detail-body">
            <h2>${r.nombre || r.name || ''}</h2>
            <p>${r.descripcion || r.description || ''}</p>
            <p><strong>Capacidad:</strong> ${r.capacidad || r.capacity || 'N/A'}</p>
            <p><strong>Piso:</strong> ${r.ubicacionpiso || r.piso || ''} · <strong>Bloque:</strong> ${r.ubicacionbloque || r.bloque || ''}</p>
            <p><strong>Horario:</strong> ${r.horario_apertura || '-'} → ${r.horario_cierre || '-'}</p>
            <p><strong>Sede:</strong> ${r.sede || r.etiqueta || ''}</p>
            <p><strong>Tipo:</strong> ${r.tipoSala || ''}</p>
            <div style="margin-top:12px; display:flex; gap:8px;">
              <label style="display:flex; flex-direction:column; gap:6px;">
                Reemplazar imagen
                <input type="file" id="admin-detail-image-file" accept="image/*" />
              </label>
            </div>
            <div style="margin-top:12px; text-align:right;">
              <button id="admin-edit-btn" class="btn">Editar</button>
              <button id="admin-toggle-active" class="btn">${(r.activo || r.active) ? 'Desactivar' : 'Activar'}</button>
              <button id="admin-delete" class="btn danger">Eliminar</button>
            </div>
            <div id="admin-edit-form-root" style="margin-top:12px; display:none;"></div>
          </div>
        </div>
      `;
      // cerrar panel + remover backdrop
      panel.querySelector('.close-panel').addEventListener('click', () => { panel.style.display = 'none'; panel.classList.remove('open'); panel.setAttribute('aria-hidden','true'); const b = document.getElementById('modal-backdrop'); if (b) { b.classList.remove('show'); setTimeout(()=>b.remove(),300); } });
      // clicking backdrop also closes
      const backdropEl = document.getElementById('modal-backdrop'); if (backdropEl) backdropEl.addEventListener('click', () => { panel.style.display = 'none'; panel.classList.remove('open'); panel.setAttribute('aria-hidden','true'); backdropEl.classList.remove('show'); setTimeout(()=>backdropEl.remove(),300); });
    } else {
      // usar modal si no hay panel
      modalRoot.style.display = 'flex';
      modalRoot.innerHTML = `
        <div class="modal-overlay"></div>
        <div class="modal-dialog">
          <button class="modal-close">×</button>
          <div class="detail-grid">
            <div class="detail-image"><img id="admin-detail-image" src="${r.imagenUrl || r.image || 'https://source.unsplash.com/800x600/?classroom'}" alt="${r.nombre || r.name}"></div>
            <div class="detail-body">
              <h2>${r.nombre || r.name || ''}</h2>
              <p>${r.descripcion || r.description || ''}</p>
              <p><strong>Capacidad:</strong> ${r.capacidad || r.capacity || 'N/A'}</p>
              <p><strong>Piso:</strong> ${r.ubicacionpiso || r.piso || ''} · <strong>Bloque:</strong> ${r.ubicacionbloque || r.bloque || ''}</p>
              <p><strong>Horario:</strong> ${r.horario_apertura || '-'} → ${r.horario_cierre || '-'}</p>
              <p><strong>Sede:</strong> ${r.sede || r.etiqueta || ''}</p>
              <p><strong>Tipo:</strong> ${r.tipoSala || ''}</p>
              <div style="margin-top:12px; display:flex; gap:8px;">
                <label style="display:flex; flex-direction:column; gap:6px;">
                  Reemplazar imagen
                  <input type="file" id="admin-detail-image-file" accept="image/*" />
                </label>
              </div>
              <div style="margin-top:12px; text-align:right;">
                <button id="admin-edit-btn" class="btn">Editar</button>
                <button id="admin-toggle-active" class="btn">${(r.activo || r.active) ? 'Desactivar' : 'Activar'}</button>
                <button id="admin-delete" class="btn danger">Eliminar</button>
              </div>
              <div id="admin-edit-form-root" style="margin-top:12px; display:none;"></div>
            </div>
          </div>
        </div>
      `;
      // cerrar modal
      modalRoot.querySelector('.modal-overlay').addEventListener('click', () => modalRoot.style.display = 'none');
      modalRoot.querySelector('.modal-close').addEventListener('click', () => modalRoot.style.display = 'none');
    }

    // toggle active
    const hostRoot = panel || modalRoot;
    hostRoot.querySelector('#admin-toggle-active').addEventListener('click', async (ev) => {
      try {
        await toggleActive(id);
        loadRoomsAdmin();
        const updated = (await db.collection('detallesSala').doc(id).get()).data() || {};
        ev.target.textContent = (updated.activo || updated.active) ? 'Desactivar' : 'Activar';
      } catch (err) { alert(err.message); }
    });

    // delete
      hostRoot.querySelector('#admin-delete').addEventListener('click', async () => {
      if (!confirm('Eliminar sala? esta acción no se puede deshacer')) return;
      try { await deleteRoom(id); if (panel) { panel.style.display = 'none'; panel.setAttribute('aria-hidden','true'); } else { modalRoot.style.display = 'none'; } loadRoomsAdmin(); } catch (err) { alert(err.message); }
    });

    // editar
    hostRoot.querySelector('#admin-edit-btn').addEventListener('click', () => {
      const root = hostRoot.querySelector('#admin-edit-form-root');
      root.style.display = 'block';
      root.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:8px;">
          <label>Nombre <input id="edit-name" value="${(r.nombre||r.name||'').replace(/"/g,'&quot;')}"></label>
          <label>Descripción <textarea id="edit-desc">${(r.descripcion||r.description||'').replace(/</g,'&lt;')}</textarea></label>
          <label>Capacidad <input id="edit-capacity" type="number" value="${r.capacidad||r.capacity||''}"></label>
          <label>Piso <input id="edit-piso" value="${(r.ubicacionpiso||r.piso||'')}" /></label>
          <label>Bloque <input id="edit-bloque" value="${(r.ubicacionbloque||r.bloque||'')}" /></label>
          <label>Horario apertura <input id="edit-opening" type="time" value="${r.horario_apertura||''}" /></label>
          <label>Horario cierre <input id="edit-closing" type="time" value="${r.horario_cierre||''}" /></label>
          <label>Sede <input id="edit-sede" value="${r.sede||r.etiqueta||''}" /></label>
          <label>Tipo <select id="edit-tipo">
            <optgroup label="Salas de Sistemas (Cómputo)">
              <option>Salas de Sistemas (Cómputo)</option>
            </optgroup>
            <optgroup label="Salas de Conferencias y Reuniones (Regionales)">
              <option>Sala Amazonas</option>
              <option>Sala Yarí</option>
              <option>Sala Caquetá</option>
              <option>Sala Guaviare</option>
              <option>Sala Putumayo</option>
            </optgroup>
            <optgroup label="Nombres de Fauna/Flora">
              <option>Sala Pirarocú</option>
              <option>Sala Arawana</option>
              <option>Sala Guacamayas</option>
              <option>Sala Flora (104)</option>
              <option>Sala Biodiversidad (105)</option>
            </optgroup>
            <optgroup label="Culturales / Indígenas">
              <option>Sala Uitoto</option>
              <option>Sala Coreguajes</option>
            </optgroup>
            <optgroup label="Otras">
              <option>Sala de Profesores</option>
              <option>Sala de Audiencias</option>
              <option>Salas de videoconferencia</option>
            </optgroup>
            <optgroup label="Ubicación especial">
              <option>Salas en la Biblioteca Central</option>
              <option>Salas en Laboratorios</option>
              <option>Auditorios Principales</option>
            </optgroup>
          </select></label>
          <div style="text-align:right;"><button id="save-room-changes" class="btn primary">Guardar cambios</button></div>
        </div>
      `;
      // establecer valor actual del tipo
      const editTipo = hostRoot.querySelector('#edit-tipo'); if (editTipo) editTipo.value = r.tipoSala || '';

      hostRoot.querySelector('#save-room-changes').addEventListener('click', async () => {
        try {
          const updates = {
            nombre: hostRoot.querySelector('#edit-name').value.trim(),
            descripcion: hostRoot.querySelector('#edit-desc').value.trim(),
            capacidad: parseInt(hostRoot.querySelector('#edit-capacity').value) || null,
            ubicacionpiso: hostRoot.querySelector('#edit-piso').value.trim(),
            ubicacionbloque: hostRoot.querySelector('#edit-bloque').value.trim(),
            horario_apertura: hostRoot.querySelector('#edit-opening').value || null,
            horario_cierre: hostRoot.querySelector('#edit-closing').value || null,
            sede: hostRoot.querySelector('#edit-sede').value || '',
            tipoSala: hostRoot.querySelector('#edit-tipo') ? hostRoot.querySelector('#edit-tipo').value || '' : (r.tipoSala||'')
          };
          // mantener campo nombre_lower para búsquedas/únicos
          if (updates.nombre) updates.nombre_lower = updates.nombre.toLowerCase();
          const fileIn = hostRoot.querySelector('#admin-detail-image-file');
          const file = fileIn && fileIn.files && fileIn.files[0];
          if (file) {
            const path = `salas/${Date.now()}_${file.name.replace(/\s+/g,'_')}`;
            const uploadSnap = await firebase.storage().ref().child(path).put(file);
            updates.imagenUrl = await uploadSnap.ref.getDownloadURL();
          }
          await db.collection('detallesSala').doc(id).update(updates);
          alert('Cambios guardados');
          loadRoomsAdmin();
          if (panel) { panel.style.display = 'none'; panel.classList.remove('open'); panel.setAttribute('aria-hidden','true'); const b = document.getElementById('modal-backdrop'); if (b) { b.classList.remove('show'); setTimeout(()=>b.remove(),300); } } else { modalRoot.style.display = 'none'; }
        } catch (err) { alert(err.message); }
      });
    });
  } catch (err) { console.error(err); if (panel) { panel.style.display = 'none'; panel.setAttribute('aria-hidden','true'); } if (modalRoot) modalRoot.style.display = 'none'; alert('Error cargando detalle de sala'); }
}
