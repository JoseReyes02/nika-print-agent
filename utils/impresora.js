const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function obtenerScriptPath() {
    // Si __dirname contiene "app.asar" (empaquetado), redirigimos a la copia
    // real que asarUnpack dejó en "app.asar.unpacked"
    if (__dirname.includes('app.asar') && !__dirname.includes('app.asar.unpacked')) {
        const dirReal = __dirname.replace('app.asar', 'app.asar.unpacked');
        return path.join(dirReal, '../scripts/send-raw-printer.ps1');
    }

    // En desarrollo, ruta normal
    return path.join(__dirname, '../scripts/send-raw-printer.ps1');
}

const SCRIPT_PATH = obtenerScriptPath();

function imprimirRaw(datos, nombreImpresora) {
    return new Promise((resolve, reject) => {
        const buffer = Buffer.isBuffer(datos) ? datos : Buffer.from(datos, 'binary');
        const tempFile = path.join(os.tmpdir(), `recibo_${Date.now()}.bin`);

        fs.writeFileSync(tempFile, buffer);

        execFile('powershell.exe', [
            '-NoProfile',
            '-ExecutionPolicy', 'Bypass',
            '-File', SCRIPT_PATH,
            '-PrinterName', nombreImpresora,
            '-FilePath', tempFile
        ], { timeout: 10000 }, (error, stdout, stderr) => {
            fs.unlink(tempFile, () => {});

            if (error) {
                return reject(new Error(stderr || error.message));
            }
            if (stdout.includes('ERROR')) {
                return reject(new Error('El script de impresión reportó un error. Verifica el nombre exacto de la impresora.'));
            }
            resolve(true);
        });
    });
}

function listarImpresoras() {
    return new Promise((resolve, reject) => {
        execFile('powershell.exe', [
            '-NoProfile',
            '-Command',
            'Get-Printer | Select-Object -ExpandProperty Name'
        ], { timeout: 8000 }, (error, stdout, stderr) => {
            if (error) {
                return reject(new Error(stderr || error.message));
            }
            const nombres = stdout
                .split('\n')
                .map(l => l.trim())
                .filter(l => l.length > 0);
            resolve(nombres);
        });
    });
}

module.exports = { imprimirRaw, listarImpresoras };