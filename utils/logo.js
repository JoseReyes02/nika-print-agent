const Jimp = require('jimp');
const GS = '\x1D';
const cache = new Map();

// Devuelve el logo como comandos ESC/POS, o '' si no hay logo o algo falla (el ticket sale sin logo)
async function logoEscpos(url, anchoMax = 320, altoMax = 160) {
    if (!url) return '';
    const clave = `${url}|${anchoMax}|${altoMax}`;
    if (cache.has(clave)) return cache.get(clave);

    try {
        const img = await Promise.race([
            Jimp.read(url),
            new Promise((_, rej) => setTimeout(() => rej(new Error('Tiempo agotado bajando el logo')), 4000))
        ]);
        img.scaleToFit(anchoMax, altoMax);

        const { data, width, height } = img.bitmap;
        const bytesPorFila = Math.ceil(width / 8);
        const buf = Buffer.alloc(bytesPorFila * height);

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const i = (y * width + x) * 4;
                const a = data[i + 3] / 255;                                   // transparencia → blanco
                const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) * a + 255 * (1 - a);
                if (lum < 160) buf[y * bytesPorFila + (x >> 3)] |= 0x80 >> (x & 7);   // punto negro
            }
        }

        const cab = GS + 'v0' + '\x00' +
            String.fromCharCode(bytesPorFila % 256, Math.floor(bytesPorFila / 256), height % 256, Math.floor(height / 256));
        const resultado = cab + buf.toString('latin1');
        cache.set(clave, resultado);   // se descarga una sola vez mientras el agente siga abierto
        return resultado;
    } catch (e) {
        console.error('No se pudo preparar el logo:', e.message);
        return '';
    }
}

module.exports = { logoEscpos };