# Sistema de Reservas - Universidad (Prototipo)

Breve: interfaz web para reservar salas especiales con roles (admin, docente, estudiante), autenticación por Firebase y notificaciones por correo via Cloud Functions.

Requisitos
- Node.js (para funciones de Cloud Functions)
- Firebase CLI (`npm install -g firebase-tools`)
- Cuenta de Firebase y proyecto creado

Contenido creado
- `index.html` — Login / Registro
- `admin.html`, `docente.html`, `estudiante.html` — Paneles por rol
- `css/` — CSS separados por página/rol
- `js/` — Lógica cliente (Firebase config, auth, rooms, admin)
- `functions/` — Cloud Functions para procesar reservas y enviar correos

Pasos rápidos de configuración
1. Crear un proyecto en Firebase y habilitar Authentication (Email/Password) y Firestore.
2. Copiar la configuración de Firebase y pegarla en `js/firebase-config.js` (reemplazar los placeholders).
3. Opcional: crear manualmente usuarios y asignar `role: "admin"` en la colección `usuarios` para el administrador.
4. Subir datos de salas (ej. `sample-data/rooms.json`) a la colección `salas` en Firestore o usar el UI de Firestore.

Cloud Functions (notificaciones por correo)
1. Ir a `sistema-reservas/functions`.
2. Ejecutar `npm install`.
3. Configurar credenciales de correo y email admin con:
   `firebase functions:config:set email.user="tu@mail" email.pass="tuappassword" admin.email="admin@tudominio"`
4. Desplegar: `firebase deploy --only functions`

Ejecutar localmente (frontend)
- Servir archivos estáticos con un servidor simple, p.ej.: `npx http-server sistema-reservas -c-1` y abrir `http://localhost:8080`.

Notas de diseño
- Cada página tiene su CSS separado en `css/`.
- La prioridad se almacena en `reservas.priority` (docente=2, estudiante=1). Las Cloud Functions aplican lógica de prioridad y envían correos.

Seguridad
- Este repositorio es un prototipo. Para producción, agregar reglas de seguridad de Firestore, validar roles con Claims y proteger las Cloud Functions.

Si quieres, continúo: 1) rellenar `firebase-config.js` (si me pasas la config) y 2) desplegar funciones (si me das permiso para ejecutar comandos).
