const {
    app,
    Tray,
    Menu,
    nativeImage,
    dialog
} = require('electron');

const path = require('path');
const { configurarActualizaciones } = require('./autoUpdater');

// ========================================
// INSTANCIA ÚNICA
// ========================================

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {

    app.quit();

} else {

    // ========================================
    // VARIABLES
    // ========================================

    let tray = null;
    let servidor = null;       // referencia al servidor Express (server.js debe exportarlo)
    let actualizador = null;   // controla la búsqueda de actualizaciones

    app.on('second-instance', () => {

        if (tray) {
            tray.displayBalloon?.({
                title: 'Nika Print Agent',
                content: 'El agente ya está ejecutándose.'
            });
        }

    });

    // ========================================
    // INICIAR AGENTE DE IMPRESIÓN
    // ========================================

    function iniciarAgente() {

        try {

            const serverPath = path.join(
                __dirname,
                'server.js'
            );

            // server.js termina con: module.exports = servidor;
            servidor = require(serverPath);

            console.log(
                '🖨️ Nika Print Agent iniciado correctamente'
            );

        } catch (error) {

            console.error(
                '❌ Error iniciando Nika Print Agent:',
                error
            );

            dialog.showErrorBox(
                'Error - Nika Print Agent',
                error.stack || error.message
            );

            app.quit();
        }
    }

    // ========================================
    // TRAY
    // ========================================

    function crearTray() {

        // El ícono vive en assets/ (carpeta aparte de build/) para que
        // siempre vaya dentro del paquete instalado.
        const rutaIcono = path.join(__dirname, 'assets', 'icon.ico');
        let icon = nativeImage.createFromPath(rutaIcono);

        if (icon.isEmpty()) {
            console.error('⚠️ No se encontró el ícono en:', rutaIcono);
        }

        tray = new Tray(icon);

        tray.setToolTip(
            'Nika Print Agent v' + app.getVersion()
        );

        const menu = Menu.buildFromTemplate([

            {
                label: 'Nika Print Agent',
                enabled: false
            },

            {
                label: 'Versión ' + app.getVersion(),
                enabled: false
            },

            {
                type: 'separator'
            },

            {
                label: 'Estado del agente',

                click: () => {

                    dialog.showMessageBox({

                        type: 'info',

                        title: 'Nika Print Agent',

                        message: 'Agente de impresión activo',

                        detail:
                            'Servidor local: http://localhost:4001\n' +
                            'Versión: ' + app.getVersion() + '\n\n' +
                            'Estado: Ejecutándose'

                    });

                }
            },

            {
                label: 'Buscar actualizaciones',

                click: () => {

                    if (actualizador) actualizador.buscarAhora();

                }
            },

            {
                type: 'separator'
            },

            {
                label: 'Salir',

                click: () => {

                    app.quit();

                }
            }

        ]);

        tray.setContextMenu(menu);
    }

    // ========================================
    // APP READY
    // ========================================

    app.whenReady().then(() => {
        // Iniciar automáticamente con Windows
        app.setLoginItemSettings({
            openAtLogin: true
        });
        console.log('');
        console.log('================================');
        console.log('      NIKA PRINT AGENT');
        console.log('================================');

        // Primero iniciamos Express
        iniciarAgente();

        // Luego creamos el icono de bandeja
        crearTray();

        // Actualizaciones automáticas desde GitHub Releases
        actualizador = configurarActualizaciones();

        console.log(
            '✓ Nika Print Agent listo'
        );

    });

    // ========================================
    // CERRAR
    // ========================================

    // Esta app no tiene ventanas: que no se cierre cuando no haya ninguna
    app.on('window-all-closed', () => {});

    // Al salir: soltar el puerto 4001 y quitar el ícono de la bandeja
    app.on('before-quit', () => {
        try {
            if (servidor && servidor.close) servidor.close();
        } catch (e) {
            console.error('Error cerrando el servidor:', e);
        }
        if (tray) {
            tray.destroy();
            tray = null;
        }
    });

}