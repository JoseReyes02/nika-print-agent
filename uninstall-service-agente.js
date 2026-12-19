const Service = require('node-windows').Service;
const path = require('path');

const svc = new Service({
    name: 'NikaPOS-AgenteImpresion',
    script: path.join(__dirname, 'server.js')
});

svc.on('uninstall', () => {
    console.log('✓ Servicio "NikaPOS-AgenteImpresion" desinstalado correctamente.');
});

svc.uninstall();