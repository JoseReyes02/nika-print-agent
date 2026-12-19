const { autoUpdater } = require('electron-updater');
const { app, dialog } = require('electron');

const CADA_HORAS = 4;

let revisionManual = false;   // pedida desde el menú de la bandeja (muestra diálogos)
let silencioWeb = false;      // pedida desde Nika POS (la web muestra su propia pantalla, sin diálogos)
let configurado = false;

// Estado que consulta Nika POS (GET /actualizacion/estado)
const estado = {
    buscando: false,
    disponible: null,      // versión nueva encontrada, o null
    descargando: false,
    progreso: 0,           // 0-100
    descargada: false,
    error: null,
    ultimaRevision: null
};

function obtenerEstado() {
    return { version: app.getVersion(), empaquetada: app.isPackaged, ...estado };
}

function configurarActualizaciones() {
    // Solo funciona en la app instalada, no con "npm start"
    if (!app.isPackaged) {
        console.log('⏭️ Actualizaciones desactivadas (modo desarrollo)');
        estado.error = 'Modo desarrollo: las actualizaciones solo funcionan en la app instalada';
        return { buscarAhora: () => dialog.showMessageBox({ type: 'info', message: 'Las actualizaciones solo funcionan en la app instalada.' }) };
    }

    if (configurado) return { buscarAhora };
    configurado = true;

    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
        estado.buscando = true;
        estado.error = null;
    });

    autoUpdater.on('update-available', (info) => {
        console.log('⬇️ Nueva versión disponible:', info.version);
        estado.buscando = false;
        estado.disponible = info.version;
        estado.descargando = true;
        estado.progreso = 0;
        estado.ultimaRevision = new Date().toISOString();
    });

    autoUpdater.on('download-progress', (p) => {
        estado.progreso = Math.round(p.percent || 0);
    });

    autoUpdater.on('update-not-available', () => {
        console.log('✅ Ya tienes la última versión');
        estado.buscando = false;
        estado.disponible = null;
        estado.ultimaRevision = new Date().toISOString();
        if (revisionManual) {
            revisionManual = false;
            dialog.showMessageBox({
                type: 'info',
                title: 'Nika Print Agent',
                message: 'Ya tienes la última versión',
                detail: 'Versión instalada: ' + app.getVersion()
            });
        }
        silencioWeb = false;
    });

    autoUpdater.on('update-downloaded', async (info) => {
        estado.descargando = false;
        estado.descargada = true;
        estado.progreso = 100;
        estado.disponible = info.version;
        revisionManual = false;

        // Si la pidió Nika POS, la web ya muestra su pantalla y decide cuándo instalar
        if (silencioWeb) { silencioWeb = false; return; }

        const { response } = await dialog.showMessageBox({
            type: 'info',
            title: 'Nika Print Agent',
            message: 'Hay una nueva versión lista (' + info.version + ')',
            detail: 'El agente se reiniciará unos segundos. Si prefieres, se instalará la próxima vez que se cierre.',
            buttons: ['Reiniciar ahora', 'Más tarde'],
            defaultId: 0,
            cancelId: 1
        });
        if (response === 0) autoUpdater.quitAndInstall(true, true);   // silencioso y vuelve a abrir
    });

    autoUpdater.on('error', (err) => {
        console.error('❌ Error de actualización:', err && err.message);
        estado.buscando = false;
        estado.descargando = false;
        estado.error = (err && err.message) || 'Error desconocido';
        silencioWeb = false;
        if (revisionManual) {
            revisionManual = false;
            dialog.showErrorBox('Nika Print Agent', 'No se pudo buscar actualizaciones:\n' + estado.error);
        }
    });

    function buscar() {
        autoUpdater.checkForUpdates().catch(e => {
            estado.buscando = false;
            estado.error = e.message;
            console.error('checkForUpdates:', e.message);
        });
    }

    // Revisión automática: a los 15 segundos de abrir y luego cada 4 horas
    setTimeout(buscar, 15000);
    setInterval(buscar, CADA_HORAS * 60 * 60 * 1000);

    return { buscarAhora };
}

// Desde el menú de la bandeja
function buscarAhora() {
    if (!app.isPackaged) return;
    if (estado.descargada) { autoUpdater.quitAndInstall(true, true); return; }
    revisionManual = true;
    autoUpdater.checkForUpdates().catch(e => {
        revisionManual = false;
        estado.error = e.message;
        dialog.showErrorBox('Nika Print Agent', 'No se pudo buscar actualizaciones:\n' + e.message);
    });
}

// Desde Nika POS: POST /actualizacion/buscar  (busca y descarga, sin diálogos)
function buscarDesdeWeb() {
    if (!app.isPackaged) return { ok: false, mensaje: estado.error || 'Modo desarrollo' };
    if (estado.descargada || estado.descargando || estado.buscando) {
        return { ok: true, mensaje: 'Ya hay una actualización en curso' };
    }
    silencioWeb = true;
    autoUpdater.checkForUpdates().catch(e => {
        silencioWeb = false;
        estado.buscando = false;
        estado.error = e.message;
    });
    return { ok: true, mensaje: 'Buscando actualización' };
}

// Desde Nika POS: POST /actualizacion/instalar  (reinicia el agente con la versión nueva)
function instalarDesdeWeb() {
    if (!estado.descargada) return { ok: false, mensaje: 'Todavía no hay una actualización descargada' };
    // Se responde primero y se reinicia un instante después
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 800);
    return { ok: true, mensaje: 'Instalando, el agente se reiniciará' };
}

module.exports = { configurarActualizaciones, obtenerEstado, buscarDesdeWeb, instalarDesdeWeb };