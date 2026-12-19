const express = require('express');
let actualizaciones = null;
try { actualizaciones = require('./autoUpdater'); } catch (e) { /* corriendo sin Electron */ }
const cors = require('cors');
const { imprimirRaw, listarImpresoras } = require('./utils/impresora');
const { construirTicketESCPOS, construirReciboIngresoESCPOS, construirPrecuentaESCPOS, construirOrdenESCPOS, sinAcentos, fechaHora } = require('./utils/ticket-builder');

const { logoEscpos } = require('./utils/logo');

// Si el logo no se puede descargar/convertir, se imprime sin logo (nunca bloquea el ticket)
const logoSeguro = async (url) => {
    try { return await logoEscpos(url); }
    catch (e) { console.warn('⚠️ Logo no disponible, se imprime sin logo:', e.message); return ''; }
};

const app = express();
const PUERTO = 4001;

// CORS abierto: este agente solo corre en localhost de la máquina de la caja,
// y necesita aceptar peticiones desde tu dominio de producción (Heroku) o localhost:4000
app.use(cors());

// Private Network Access: Chrome/Electron exige este header cuando una página
// servida desde un origen público (ej. Heroku) intenta contactar una dirección
// privada/loopback como localhost:4001. Sin esto, el navegador bloquea la
// petición en el preflight aunque el CORS esté abierto.
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    next();
});

app.use(express.json({ limit: '2mb' }));

// Healthcheck simple para que el frontend detecte si el agente está corriendo
app.get('/estado', (req, res) => {
    res.json({ ok: true, version: require('./package.json').version });
});

app.get('/actualizacion/estado', (req, res) => {
    if (!actualizaciones) return res.json({ ok: false, mensaje: 'No disponible' });
    res.json({ ok: true, ...actualizaciones.obtenerEstado() });
});

app.post('/actualizacion/buscar', (req, res) => {
    if (!actualizaciones) return res.status(501).json({ ok: false, mensaje: 'No disponible' });
    res.json(actualizaciones.buscarDesdeWeb());
});

app.post('/actualizacion/instalar', (req, res) => {
    if (!actualizaciones) return res.status(501).json({ ok: false, mensaje: 'No disponible' });
    res.json(actualizaciones.instalarDesdeWeb());
});

app.get('/impresoras', async (req, res) => {
    try {
        const impresoras = await listarImpresoras();
        res.json({ ok: true, impresoras });
    } catch (error) {
        console.error('Error listando impresoras:', error);
        res.status(500).json({ ok: false, mensaje: error.message });
    }
});

app.post('/imprimir/prueba', async (req, res) => {
    try {
        const { nombreImpresora, empresa } = req.body;
        if (!nombreImpresora) {
            return res.status(400).json({ ok: false, mensaje: 'Falta el nombre de la impresora' });
        }

        const ESC = '\x1B';
        const GS = '\x1D';
        const datos =
            ESC + '@' +
            ESC + 'a' + '\x01' +
            ESC + 'E' + '\x01' +
            sinAcentos(empresa?.nombre || 'MI NEGOCIO') + '\n' +
            ESC + 'E' + '\x00' +
            '--------------------------------\n' +
            'PRUEBA DE IMPRESION\n' +
            fechaHora(new Date()) + '\n' +
            '--------------------------------\n\n\n' +
            GS + 'V' + '\x00';

        await imprimirRaw(datos, nombreImpresora);
        res.json({ ok: true, mensaje: 'Impreso correctamente' });
    } catch (error) {
        console.error('Error al imprimir prueba:', error);
        res.status(500).json({ ok: false, mensaje: error.message });
    }
});

app.post('/imprimir/factura', async (req, res) => {
    try {
        const { nombreImpresora, recibo, negocio, cliente, usuario } = req.body;
        if (!nombreImpresora) {
            return res.status(400).json({ ok: false, mensaje: 'No hay impresora configurada' });
        }
        const logo = await logoSeguro(negocio?.logoUrl);
        const datos = construirTicketESCPOS({ recibo, negocio, cliente: cliente || {}, usuario, logo });
        await imprimirRaw(datos, nombreImpresora);
        res.json({ ok: true, mensaje: 'Factura impresa correctamente' });
    } catch (error) {
        console.error('Error imprimiendo factura:', error);
        res.status(500).json({ ok: false, mensaje: error.message });
    }
});

app.post('/imprimir/recibo-ingreso', async (req, res) => {
    try {
        const { nombreImpresora, recibo, negocio, totalPendiente } = req.body;
        if (!nombreImpresora) {
            return res.status(400).json({ ok: false, mensaje: 'No hay impresora configurada' });
        }
        const logo = await logoSeguro(negocio?.logoUrl);
        const datos = construirReciboIngresoESCPOS({ recibo, negocio, totalPendiente, logo });
        await imprimirRaw(datos, nombreImpresora);
        res.json({ ok: true, mensaje: 'Recibo impreso correctamente' });
    } catch (error) {
        console.error('Error imprimiendo recibo de ingreso:', error);
        res.status(500).json({ ok: false, mensaje: error.message });
    }
});

// Precuenta: recibo NO fiscal de una orden de restaurante sin cobrar
app.post('/imprimir/precuenta', async (req, res) => {
    try {
        const { nombreImpresora, orden, negocio, servicio, nombreServicio } = req.body;
        if (!nombreImpresora) {
            return res.status(400).json({ ok: false, mensaje: 'No hay impresora configurada' });
        }
        if (!orden) {
            return res.status(400).json({ ok: false, mensaje: 'Falta la orden' });
        }
        const logo = await logoSeguro(negocio?.logoUrl);
        const datos = construirPrecuentaESCPOS({ orden, negocio, logo, servicio, nombreServicio });
        await imprimirRaw(datos, nombreImpresora);
        res.json({ ok: true, mensaje: 'Precuenta impresa correctamente' });
    } catch (error) {
        console.error('Error imprimiendo precuenta:', error);
        res.status(500).json({ ok: false, mensaje: error.message });
    }
});

app.post('/imprimir/orden', async (req, res) => {
    try {
        const { nombreImpresora, orden, negocio, titulo } = req.body;     // ← titulo
        if (!nombreImpresora) return res.status(400).json({ ok: false, mensaje: 'No hay impresora configurada' });
        if (!orden) return res.status(400).json({ ok: false, mensaje: 'Falta la orden' });
        await imprimirRaw(construirOrdenESCPOS({ orden, negocio, titulo }), nombreImpresora);   // ← titulo
        res.json({ ok: true, mensaje: 'Orden impresa correctamente' });
    } catch (error) {
        console.error('Error imprimiendo orden:', error);
        res.status(500).json({ ok: false, mensaje: error.message });
    }
});

const servidor = app.listen(PUERTO, '127.0.0.1', () => {
    console.log(`✓ Agente de impresión Nika POS corriendo en http://localhost:${PUERTO}`);
});

servidor.on('error', (error) => {
    console.error('❌ ERROR DEL SERVIDOR:', error);
});

process.on('uncaughtException', (error) => {
    console.error('❌ UNCAUGHT EXCEPTION:', error);
});

process.on('unhandledRejection', (reason) => {
    console.error('❌ UNHANDLED REJECTION:', reason);
});

process.on('exit', (code) => {
    console.log('⚠️ SERVER.JS ESTÁ TERMINANDO. Código:', code);
});