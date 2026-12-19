const Service = require('node-windows').Service;
const path = require('path');

const svc = new Service({
    name: 'NikaPOS-AgenteImpresion',
    description: 'Agente local de impresión de Nika POS (puerto 4001)',
    script: path.join(__dirname, 'server.js'),
    nodeOptions: [],
    wait: 2,
    grow: 0.5,
    maxRestarts: 10
});

svc.on('install', () => {
    console.log('✓ Servicio "NikaPOS-AgenteImpresion" instalado correctamente.');
    svc.start();
});

svc.on('start', () => {
    console.log('✓ Servicio iniciado. Debería estar corriendo en http://localhost:4001');
});

svc.on('error', (err) => {
    console.error('✗ Error instalando el servicio:', err);
});

svc.on('alreadyinstalled', () => {
    console.log('El servicio ya estaba instalado. Iniciándolo...');
    svc.start();
});

svc.install();