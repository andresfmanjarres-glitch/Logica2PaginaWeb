const functions = require('firebase-functions');
const admin = require('firebase-admin');
const nodemailer = require('nodemailer');

admin.initializeApp();
const db = admin.firestore();

// Transporter configurado por functions config: functions.config().email.user / .pass
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: functions.config().email.user,
    pass: functions.config().email.pass
  }
});

async function sendEmail(to, subject, text) {
  try {
    const mail = { from: functions.config().email.user, to, subject, text };
    await transporter.sendMail(mail);
    console.log('Email enviado a', to);
  } catch (err) {
    console.error('Error enviando email', err);
  }
}

exports.processReservation = functions.firestore.document('reservas/{id}').onCreate(async (snap, context) => {
  const reservation = snap.data();
  const id = context.params.id;
  const { roomId, start, end, role, userEmail } = reservation;
  const priority = reservation.priority || (role === 'docente' ? 2 : 1);

  const startDate = (start && start.toDate) ? start.toDate() : new Date(start);
  const endDate = (end && end.toDate) ? end.toDate() : new Date(end);

  // Verificar conflictos con reservas aprobadas
  const conflictsSnap = await db.collection('reservas')
    .where('roomId', '==', roomId)
    .where('status', '==', 'aprobado')
    .get();
  let conflict = false;
  conflictsSnap.forEach(doc => {
    const r = doc.data();
    const rStart = r.start.toDate();
    const rEnd = r.end.toDate();
    if (!(endDate <= rStart || startDate >= rEnd)) conflict = true;
  });

  if (conflict) {
    await db.collection('reservas').doc(id).update({ status: 'rechazado', reason: 'Conflicto con reserva aprobada' });
    await sendEmail(userEmail, 'Reserva rechazada', 'Su reserva fue rechazada por conflicto con otra reserva aprobada.');
    return null;
  }

  if (role === 'docente') {
    // Auto-aprobar docente
    await db.collection('reservas').doc(id).update({ status: 'aprobado' });

    // Rechazar pendientes de menor prioridad que se solapen
    const pendingSnap = await db.collection('reservas')
      .where('roomId', '==', roomId)
      .where('status', '==', 'pendiente')
      .get();

    for (const doc of pendingSnap.docs) {
      const other = doc.data();
      const otherStart = other.start.toDate();
      const otherEnd = other.end.toDate();
      if (!(endDate <= otherStart || startDate >= otherEnd)) {
        if ((other.priority || 1) < priority) {
          await doc.ref.update({ status: 'rechazado', reason: 'Prioridad docente' });
          await sendEmail(other.userEmail, 'Reserva rechazada', 'Su reserva fue rechazada por prioridad de un docente.');
        }
      }
    }

    await sendEmail(userEmail, 'Reserva aprobada', 'Su reserva ha sido aprobada automáticamente (prioridad docente).');
  } else {
    // estudiante: dejar en pendiente y avisar al admin
    const adminEmail = functions.config().admin ? functions.config().admin.email : null;
    if (adminEmail) {
      await sendEmail(adminEmail, 'Nueva reserva pendiente', `Nueva reserva de ${userEmail} en sala ${roomId}. Revisar panel de administración.`);
    }
    await sendEmail(userEmail, 'Solicitud recibida', 'Su solicitud fue recibida y está pendiente de aprobación por el administrador.');
  }

  return null;
});

exports.onReservationUpdate = functions.firestore.document('reservas/{id}').onUpdate(async (change, context) => {
  const before = change.before.data();
  const after = change.after.data();
  if (before.status !== after.status) {
    if (after.status === 'aprobado') {
      await sendEmail(after.userEmail, 'Reserva aprobada', 'Su reserva fue aprobada por el administrador');
    } else if (after.status === 'rechazado') {
      await sendEmail(after.userEmail, 'Reserva rechazada', 'Su reserva fue rechazada por el administrador');
    }
  }
  return null;
});
