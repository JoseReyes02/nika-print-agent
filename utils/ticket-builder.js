const ESC = '\x1B';
const GS = '\x1D';

const INIT = ESC + '@';
const ALIGN_CENTER = ESC + 'a' + '\x01';
const ALIGN_LEFT = ESC + 'a' + '\x00';
const ALIGN_RIGHT = ESC + 'a' + '\x02';
const BOLD_ON = ESC + 'E' + '\x01';
const BOLD_OFF = ESC + 'E' + '\x00';
const DOBLE_ALTO = GS + '!' + '\x11';
const NORMAL = GS + '!' + '\x00';
const CORTE = GS + 'V' + '\x00';
const ALTO_2X = GS + '!' + '\x01';   // solo doble alto (el ancho queda normal)

const ANCHO = 48; // Caracteres por línea (48 para 80mm en la mayoría de impresoras térmicas, 32 para 58mm)
// Si tu impresora es distinta, prueba con 42 o 46 hasta que el ticket llene el ancho del papel sin sobrar espacio.

function formatNumber(n) {
    const num = Number(n) || 0;
    return num.toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function lineaDoble(char = '-') {
    return char.repeat(ANCHO) + '\n';
}

// Reparte un texto largo en varias líneas respetando el ancho del papel.
// Una palabra más larga que el ancho se parte; nunca devuelve una línea vacía al inicio.
function envolverTexto(texto, ancho) {
    const palabras = String(texto).split(' ').filter(p => p !== '');
    const lineas = [];
    let actual = '';

    palabras.forEach(palabra => {
        while (palabra.length > ancho) {
            if (actual) { lineas.push(actual); actual = ''; }
            lineas.push(palabra.slice(0, ancho));
            palabra = palabra.slice(ancho);
        }
        if ((actual + ' ' + palabra).trim().length > ancho) {
            lineas.push(actual);
            actual = palabra;
        } else {
            actual = (actual + ' ' + palabra).trim();
        }
    });
    if (actual) lineas.push(actual);
    return lineas.length ? lineas : [''];
}

// Alinea dos textos en los extremos de la línea (izquierda / derecha)
function filaDosColumnas(izq, der, ancho = ANCHO) {
    const espacio = ancho - izq.length - der.length;
    if (espacio < 1) {
        return izq + '\n' + ' '.repeat(Math.max(ancho - der.length, 0)) + der + '\n';
    }
    return izq + ' '.repeat(espacio) + der + '\n';
}

// Logo del negocio (ya convertido a comandos ESC/POS por utils/logo.js), centrado arriba.
// Si no hay logo, no agrega nada.
function bloqueLogo(logo) {
    return logo ? ALIGN_CENTER + logo + '\n' : '';
}

// QR nativo ESC/POS (GS ( k) para la representación impresa del e-CF.
// La URL del QR la arma el sistema al firmar y viene en recibo.qrUrl.
function qrEscpos(url, tamanoModulo = 5) {
    if (!url) return '';
    const datos = String(url);
    const largo = datos.length + 3;
    const pL = String.fromCharCode(largo % 256);
    const pH = String.fromCharCode(Math.floor(largo / 256));
    return (
        GS + '(k\x04\x00\x31\x41\x32\x00' +                              // modelo 2
        GS + '(k\x03\x00\x31\x43' + String.fromCharCode(tamanoModulo) +  // tamaño del punto
        GS + '(k\x03\x00\x31\x45\x31' +                                  // corrección de errores M
        GS + '(k' + pL + pH + '\x31\x50\x30' + datos +                    // guardar la URL
        GS + '(k\x03\x00\x31\x51\x30'                                     // imprimir
    );
}

function construirTicketESCPOS({ recibo, negocio, cliente, usuario, logo }) {
    negocio = negocio || {};
    cliente = cliente || {};

    let fechaVencimiento = '';
    if (recibo.condicion === 'Credito' && recibo.date && recibo.dias) {
        const f = new Date(recibo.date);
        f.setDate(f.getDate() + parseInt(recibo.dias));
        fechaVencimiento = f.toLocaleDateString('es-DO');
    }

    // El comprobante es electrónico solo si es E31/E32/E34 — B01/B02 es NCF tradicional
    const esElectronico = ['E31', 'E32', 'E34'].includes(recibo.tipoNCF);
    const esNotaCredito = recibo.tipoNCF === 'E34';
    const etiquetaNCF = esElectronico ? 'e-NCF' : 'NCF';

    let out = '';
    out += INIT;
    out += bloqueLogo(logo);

    // Encabezado del negocio
    out += ALIGN_CENTER + BOLD_ON + DOBLE_ALTO;
    out += envolverTexto(sinAcentos(negocio.nombre || 'MI NEGOCIO'), Math.floor(ANCHO / 2)).join('\n') + '\n';
    out += NORMAL + BOLD_OFF;
    if (negocio.rnc) out += 'RNC: ' + negocio.rnc + '\n';
    if (negocio.direccion) out += sinAcentos(negocio.direccion) + '\n';
    if (negocio.telefono) out += 'Tel: ' + negocio.telefono + '\n';
    out += lineaDoble('=');

    // Datos de la factura
    out += ALIGN_LEFT;
    if (esNotaCredito) {
        out += ALIGN_CENTER + BOLD_ON + 'NOTA DE CREDITO ELECTRONICA' + BOLD_OFF + '\n' + ALIGN_LEFT;
        out += 'Fecha: ' + fechaHora(recibo.date) + '\n';
        if (recibo.ncf) out += etiquetaNCF + ': ' + recibo.ncf + '\n';
        out += BOLD_ON + 'Modifica: ' + (recibo.ncfModificadoECF || '-') + BOLD_OFF + '\n';
        out += 'Factura #' + recibo.numFactura + '\n';
    } else {
        out += BOLD_ON + 'FACTURA #' + recibo.numFactura + BOLD_OFF + '\n';
        out += 'Fecha: ' + fechaHora(recibo.date) + '\n';
        out += 'Condicion: ' + sinAcentos((recibo.condicion || '').toUpperCase()) + '\n';
        if (recibo.ncf) out += etiquetaNCF + ': ' + recibo.ncf + '\n';
    }
    if (!esNotaCredito && recibo.condicion === 'Credito' && fechaVencimiento) {
        out += 'Vencimiento: ' + fechaVencimiento + '\n';
    }
    out += lineaDoble();

    // Cliente
    out += 'Cliente: ' + sinAcentos(recibo.nombreCliente || cliente.nombre || '-') + '\n';
    if (cliente.cedula) out += 'RNC/Cedula: ' + cliente.cedula + '\n';
    out += 'Vendedor: ' + sinAcentos(usuario?.nombre || recibo.nombreFacturador || '-') + '\n';
    out += lineaDoble();

    // Items
    (recibo.facturados || []).forEach(item => {
        const descLineas = envolverTexto(sinAcentos(item.descripcion || ''), ANCHO);
        out += BOLD_ON + descLineas[0] + BOLD_OFF + '\n';
        for (let i = 1; i < descLineas.length; i++) {
            out += descLineas[i] + '\n';
        }
        const detalle = `${item.cantidad} x ${formatNumber(item.precio)}`;
        const totalItem = 'RD$ ' + formatNumber(item.importe);
        out += filaDosColumnas(detalle, totalItem);
    });
    out += lineaDoble();

    // Totales (Subtotal, Descuento, ITBIS, Cargo por servicio)
    const subtotalBase = recibo.subtotal || 0;
    const montoDescuento = recibo.montoDescuento || 0;

    out += filaDosColumnas('Subtotal:', 'RD$ ' + formatNumber(subtotalBase));

    const etiquetaDescuento = (montoDescuento > 0 && recibo.tipoDescuento === 'porcentaje')
        ? `Descuento (${((montoDescuento / (subtotalBase || 1)) * 100).toFixed(1)}%):`
        : 'Descuento:';
    out += filaDosColumnas(etiquetaDescuento, '-RD$ ' + formatNumber(montoDescuento));

    out += filaDosColumnas('ITBIS:', 'RD$ ' + formatNumber(recibo.itebisCalculado || 0));

    // Cargo por servicio (solo si la venta lo tiene)
    if (Number(recibo.montoServicio) > 0) {
        const nombreCargo = recibo.nombreServicio || negocio.nombreServicio || 'Cargo por servicio';
        out += filaDosColumnas(
            sinAcentos(nombreCargo) + ':',
            'RD$ ' + formatNumber(recibo.montoServicio)
        );
    }

    // Recargo por pago con tarjeta (solo si la venta lo tiene)
    if (Number(recibo.recargoTarjeta) > 0) {
        const pctRecargo = Number(recibo.recargoTarjetaPct ?? negocio.recargoTarjetaPct);
        const etiquetaRecargo = pctRecargo > 0
            ? `Recargo tarjeta (${Number(pctRecargo.toFixed(2))}%):`
            : 'Recargo tarjeta:';
        out += filaDosColumnas(etiquetaRecargo, 'RD$ ' + formatNumber(recibo.recargoTarjeta));
    }

    out += lineaDoble();
    out += BOLD_ON + DOBLE_ALTO;
    out += filaDosColumnas(esNotaCredito ? 'CREDITO:' : 'TOTAL:', 'RD$ ' + formatNumber(recibo.monto), Math.floor(ANCHO / 2));
    out += NORMAL + BOLD_OFF;

    out += '\n';

    // Detalle de pago, debajo del TOTAL (la nota de crédito no lleva)
    if (esNotaCredito) {
        // nada: no hubo cobro
    } else if (recibo.condicion === 'Contado') {
        // Efectivo recibido: negrita y doble alto (el ancho queda normal)
        out += BOLD_ON + ALTO_2X;
        out += filaDosColumnas('Efectivo recibido:', 'RD$ ' + formatNumber(recibo.efectivoRecibido || 0));
        out += NORMAL + BOLD_OFF;

        // DEVUELTA: doble tamaño y entre dos líneas, para que se lea de un vistazo
        out += lineaDoble('-');
        out += BOLD_ON + DOBLE_ALTO;
        out += filaDosColumnas('DEVUELTA:', 'RD$ ' + formatNumber(recibo.devuelta || 0), Math.floor(ANCHO / 2));
        out += NORMAL + BOLD_OFF;
        out += lineaDoble('-');

        out += filaDosColumnas('Metodo de pago:', sinAcentos(recibo.metodoPago || '-'));
    } else if (recibo.condicion === 'Credito') {
        out += BOLD_ON;
        out += filaDosColumnas('Deuda total del cliente:', 'RD$ ' + formatNumber(recibo.totalDeuda || 0));
        out += BOLD_OFF;
    }

    out += lineaDoble('=');

    // Mensaje / condiciones
    out += ALIGN_CENTER;
    if (esNotaCredito) {
        out += 'Anulacion total de la factura\n' + (recibo.ncfModificadoECF || '') + '\n';
    } else if (recibo.condicion === 'Credito') {
        out += 'Exija su factura original al saldar.\n';
        if (negocio.bancos && negocio.bancos.length) {
            out += sinAcentos(negocio.bancos.map(b => `${b.banco} ${b.cuenta}`).join(' / ')) + '\n';
        }
    } else {
        out += 'Gracias por su compra. Vuelva pronto!\n';
    }

    // Firma del cliente (solo facturas a crédito)
    if (!esNotaCredito && recibo.condicion === 'Credito') {
        const nombreFirma = sinAcentos(recibo.nombreCliente || cliente.nombre || '');
        const textoCompromiso = 'Reconozco haber recibido lo descrito en esta factura y me comprometo a pagar RD$ '
            + formatNumber(recibo.monto)
            + (fechaVencimiento ? ' a mas tardar el ' + fechaVencimiento + '.' : ' en el plazo acordado.');
        out += '\n' + ALIGN_LEFT;
        envolverTexto(textoCompromiso, ANCHO).forEach(l => { out += l + '\n'; });
        out += ALIGN_CENTER;
        out += '\n\n\n';
        out += '________________________________\n';
        out += BOLD_ON + 'FIRMA DEL CLIENTE' + BOLD_OFF + '\n';
        if (nombreFirma) out += nombreFirma + '\n';
        if (cliente.cedula) out += 'RNC/Cedula: ' + cliente.cedula + '\n';
    }

    if (recibo.estadoECF === 'PENDIENTE_SINC') {
        // Venta sin e-CF todavía (sin internet): comprobante provisional
        out += '\n' + lineaDoble('-');
        out += BOLD_ON;
        out += 'COMPROBANTE PROVISIONAL\n';
        out += 'SIN VALOR FISCAL\n';
        out += BOLD_OFF;
        out += (esNotaCredito ? 'Su nota de credito (e-CF) se emitira\n' : 'Su factura electronica (e-CF) se emitira\n');
        out += 'automaticamente al restablecer la conexion.\n';
        out += '\n';

    } else if (recibo.ncf) {
        out += '\n' + lineaDoble('-');
        out += BOLD_ON + etiquetaNCF + ': ' + recibo.ncf + BOLD_OFF + '\n';

        if (esElectronico && recibo.codigoSeguridad) {
            // Representación impresa del e-CF: QR + código de seguridad + fecha de firma
            out += 'Codigo de seguridad: ' + recibo.codigoSeguridad + '\n';
            out += 'Fecha firma: ' + String(recibo.fechaHoraFirma || '').replace('T', ' ').substring(0, 19) + '\n';
            if (recibo.qrUrl) {
                out += '\n' + qrEscpos(recibo.qrUrl, 5) + '\n';
            }
        } else if (esElectronico && recibo.estadoECF) {
            out += 'Estado: ' + recibo.estadoECF + '\n';
        }
        out += '\n';
    }

    out += 'Nika POS - 829-496-5171\n';
    out += fechaHora(new Date()) + '\n';
    out += '\n\n\n\n';
    out += CORTE;

    return out;
}

function construirReciboIngresoESCPOS({ recibo, negocio, totalPendiente, logo }) {
    negocio = negocio || {};

    let out = '';
    out += INIT;
    out += bloqueLogo(logo);

    // Encabezado del negocio
    out += ALIGN_CENTER + BOLD_ON + DOBLE_ALTO;
    out += envolverTexto(sinAcentos(negocio.nombre || 'MI NEGOCIO'), Math.floor(ANCHO / 2)).join('\n') + '\n';
    out += NORMAL + BOLD_OFF;
    if (negocio.rnc) out += 'RNC: ' + negocio.rnc + '\n';
    if (negocio.direccion) out += sinAcentos(negocio.direccion) + '\n';
    if (negocio.telefono) out += 'Tel: ' + negocio.telefono + '\n';
    out += lineaDoble('=');

    // Título
    out += BOLD_ON + 'RECIBO DE INGRESO #' + recibo.numIngreso + BOLD_OFF + '\n';
    out += lineaDoble();

    // Datos del cliente / pago
    out += ALIGN_LEFT;
    out += 'Cliente: ' + sinAcentos(recibo.nombreCliente || '-') + '\n';
    out += 'Fecha: ' + (recibo.fechaRegistro || '-') + '\n';
    out += 'Facturador: ' + sinAcentos(recibo.nombreUsuario || '-') + '\n';
    out += 'Pago: ' + sinAcentos(recibo.metodoPago || '-') + '\n';
    out += lineaDoble();

    // Facturas afectadas
    out += BOLD_ON + 'Factura' + ' '.repeat(ANCHO - 'Factura'.length - 'Abonado'.length) + 'Abonado' + BOLD_OFF + '\n';
    (recibo.facturasAfectadas || []).forEach(fs => {
        out += filaDosColumnas(String(fs.numFactura), 'RD$ ' + formatNumber(fs.abonado));
    });
    out += lineaDoble();

    // Totales
    out += filaDosColumnas('Monto recibido:', 'RD$ ' + formatNumber(recibo.montoRecibido));
    out += BOLD_ON;
    out += filaDosColumnas('Total cobrado:', 'RD$ ' + formatNumber(recibo.montoCobrado));
    out += BOLD_OFF;
    out += filaDosColumnas('Cambio:', 'RD$ ' + formatNumber(recibo.cambio));
    out += lineaDoble();

    out += BOLD_ON;
    out += filaDosColumnas('BALANCE PENDIENTE:', 'RD$ ' + formatNumber(totalPendiente));
    out += BOLD_OFF;
    out += lineaDoble('=');

    // Firma
    out += ALIGN_CENTER;
    out += '\n\n';
    out += '________________________\n';
    out += 'Recibido Conforme\n\n';
    out += 'Nika POS - 829-496-5171\n';
    out += fechaHora(new Date()) + '\n';
    out += '\n\n\n\n';
    out += CORTE;

    return out;
}

// Precuenta: recibo NO fiscal de una orden de restaurante que todavía no se ha cobrado.
// No crea factura ni toca el inventario; solo muestra el detalle y el total.
function construirPrecuentaESCPOS({ orden, negocio, logo, servicio, nombreServicio }) {
    negocio = negocio || {};
    const tipo = orden.tipo === 'delivery' ? 'DELIVERY' : orden.tipo === 'llevar' ? 'PARA LLEVAR' : 'COMER AQUI';
    // La mesa solo aplica a "comer aqui"
    const mesa = (orden.tipo !== 'delivery' && orden.tipo !== 'llevar' && orden.mesa)
        ? sinAcentos(String(orden.mesa)).toUpperCase() : '';

    let out = INIT;
    out += bloqueLogo(logo);

    // Encabezado del negocio
    out += ALIGN_CENTER + BOLD_ON + DOBLE_ALTO;
    out += envolverTexto(sinAcentos(negocio.nombre || 'MI NEGOCIO'), Math.floor(ANCHO / 2)).join('\n') + '\n';
    out += NORMAL + BOLD_OFF;
    if (negocio.rnc) out += 'RNC: ' + negocio.rnc + '\n';
    if (negocio.direccion) out += sinAcentos(negocio.direccion) + '\n';
    if (negocio.telefono) out += 'Tel: ' + negocio.telefono + '\n';
    out += lineaDoble('=');

    // Sello PRECUENTA
    out += BOLD_ON + DOBLE_ALTO + 'PRECUENTA\n' + NORMAL + BOLD_OFF;
    out += 'Orden #' + orden.numero + ' - ' + tipo + '\n';
    if (mesa) out += BOLD_ON + DOBLE_ALTO + 'MESA ' + mesa + '\n' + NORMAL + BOLD_OFF;
    if (orden.cliente) out += BOLD_ON + sinAcentos(orden.cliente) + BOLD_OFF + '\n';
    out += fechaHora(orden.createdAt || new Date()) + '\n';
    out += lineaDoble();

    // Items
    out += ALIGN_LEFT;
    (orden.items || []).forEach(i => {
        const variante = i.variante || ((i.opciones || []).find(o => o.reemplazaPrecio) || {}).nombre || '';
        const nombre = variante ? `${i.descripcion} ${String(variante).toUpperCase()}` : i.descripcion;
        const agregados = (i.agregados && i.agregados.length)
            ? i.agregados
            : (i.opciones || []).filter(o => !o.reemplazaPrecio).map(o => o.nombre);
        const importe = Number(i.importe) || (Number(i.precio) || 0) * (Number(i.cantidad) || 0);

        const lineas = envolverTexto(sinAcentos(nombre), ANCHO);
        out += BOLD_ON + lineas[0] + BOLD_OFF + '\n';
        for (let k = 1; k < lineas.length; k++) out += lineas[k] + '\n';
        agregados.forEach(a => { out += '   + ' + sinAcentos(a) + '\n'; });
        out += filaDosColumnas(`${i.cantidad} x ${formatNumber(i.precio)}`, 'RD$ ' + formatNumber(importe));
    });
    out += lineaDoble();

    // Totales (el cargo por servicio se suma al total)
    const cargo = Number(servicio) > 0 ? Number(servicio) : 0;
    if (Number(orden.envio) > 0) out += filaDosColumnas('Envio:', 'RD$ ' + formatNumber(orden.envio));
    if (cargo > 0) out += filaDosColumnas(sinAcentos(nombreServicio || 'Cargo por servicio') + ':', 'RD$ ' + formatNumber(cargo));
    out += BOLD_ON + DOBLE_ALTO;
    out += filaDosColumnas('TOTAL:', 'RD$ ' + formatNumber((Number(orden.total) || 0) + cargo), Math.floor(ANCHO / 2));
    out += NORMAL + BOLD_OFF;

    // Pie
    out += ALIGN_CENTER;
    out += BOLD_ON + 'NO PAGADA\n' + BOLD_OFF;
    out += 'Este documento no es comprobante fiscal\n';
    out += fechaHora(new Date()) + '\n';
    out += '\n\n\n\n';
    out += CORTE;

    return out;
}

// --- Helpers (ponlos una sola vez, antes de las funciones de ticket) ---

// Quita tildes y ñ: la impresora no lee UTF-8
function sinAcentos(texto) {
    return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// "21/11/2026 03:39 PM" sin espacios especiales
function fechaHora(fecha) {
    const d = new Date(fecha || Date.now());
    const p = (n) => String(n).padStart(2, '0');
    const h = d.getHours();
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(h % 12 || 12)}:${p(d.getMinutes())} ${h >= 12 ? 'PM' : 'AM'}`;
}

// Ticket de una orden de restaurante (lo que se imprime al llegar a cocina)
function construirOrdenESCPOS({ orden, negocio, logo, titulo }) {
    negocio = negocio || {};
    const tipo = orden.tipo === 'delivery' ? 'DELIVERY' : orden.tipo === 'llevar' ? 'PARA LLEVAR' : 'COMER AQUI';
    // La mesa solo aplica a "comer aqui"
    const mesa = (orden.tipo !== 'delivery' && orden.tipo !== 'llevar' && orden.mesa)
        ? sinAcentos(String(orden.mesa)).toUpperCase() : '';

    let out = INIT;
    out += bloqueLogo(logo);
    out += ALIGN_CENTER + BOLD_ON;
    out += sinAcentos(negocio.nombre || 'MI NEGOCIO') + '\n' + BOLD_OFF;
    out += lineaDoble('=');
    out += BOLD_ON + DOBLE_ALTO + 'ORDEN #' + orden.numero + '\n' + NORMAL + BOLD_OFF;
    // MODIFICADA / ADICIONAL (solo cuando la orden se reimprime por un cambio)
    if (titulo) out += BOLD_ON + DOBLE_ALTO + '** ' + sinAcentos(titulo).toUpperCase() + ' **' + '\n' + NORMAL + BOLD_OFF;
    out += BOLD_ON + tipo + BOLD_OFF + '\n';
    if (mesa) out += BOLD_ON + DOBLE_ALTO + 'MESA ' + mesa + '\n' + NORMAL + BOLD_OFF;
    if (orden.cliente) out += BOLD_ON + sinAcentos(orden.cliente) + BOLD_OFF + '\n';
    out += fechaHora(orden.createdAt) + '\n';
    out += ALIGN_LEFT + lineaDoble();

    if (orden.tipo === 'delivery' && orden.delivery) {
        const d = orden.delivery;
        out += 'Tel: ' + (d.telefono || '') + '\n';
        envolverTexto('Dir: ' + sinAcentos(d.direccion), ANCHO).forEach(l => { out += l + '\n'; });
        if (d.referencia) envolverTexto('Ref: ' + sinAcentos(d.referencia), ANCHO).forEach(l => { out += l + '\n'; });
        out += lineaDoble();
    }

    (orden.items || []).forEach(i => {
        const variante = i.variante || ((i.opciones || []).find(o => o.reemplazaPrecio) || {}).nombre || '';
        const nombre = variante ? `${i.descripcion} ${String(variante).toUpperCase()}` : i.descripcion;
        const agregados = (i.agregados && i.agregados.length)
            ? i.agregados
            : (i.opciones || []).filter(o => !o.reemplazaPrecio).map(o => o.nombre);

        // Marca de plato adicional, solo si no viene un título (con título ya se sabe cuál es)
        const marcaAdic = (!titulo && Number(i.ronda) > 0) ? ' (ADIC.)' : '';

        // Cantidad y plato en grande: ancho normal (ANCHO) y solo doble alto
        envolverTexto(sinAcentos(`${i.cantidad} x ${nombre}${marcaAdic}`), ANCHO).forEach(l => {
            out += BOLD_ON + ALTO_2X + l + '\n' + NORMAL + BOLD_OFF;
        });
        agregados.forEach(a => {
            envolverTexto('   + ' + sinAcentos(a), ANCHO).forEach(l => { out += l + '\n'; });
        });
        if (i.nota) {
            envolverTexto('** ' + sinAcentos(i.nota).toUpperCase() + ' **', ANCHO - 3).forEach(l => {
                out += BOLD_ON + '   ' + l + BOLD_OFF + '\n';
            });
        }
        out += '\n';
    });
    out += lineaDoble();

    if (orden.nota) {
        envolverTexto('NOTA: ' + sinAcentos(orden.nota), ANCHO).forEach(l => { out += BOLD_ON + l + BOLD_OFF + '\n'; });
        out += lineaDoble();
    }
    if (Number(orden.envio) > 0) out += filaDosColumnas('Envio:', 'RD$ ' + formatNumber(orden.envio));
    out += BOLD_ON + filaDosColumnas('TOTAL:', 'RD$ ' + formatNumber(orden.total)) + BOLD_OFF;
    out += ALIGN_CENTER + '\n' + BOLD_ON + (orden.pagado ? 'PAGADO' : 'PENDIENTE DE PAGO') + BOLD_OFF + '\n';
    if (orden.nombreUsuario) out += 'Atendido por: ' + sinAcentos(orden.nombreUsuario) + '\n';
    out += 'Este recibo no es comprobante fiscal\n';
    out += '\n\n\n\n' + CORTE;
    return out;
}


module.exports = { construirTicketESCPOS, construirReciboIngresoESCPOS, construirPrecuentaESCPOS, construirOrdenESCPOS, sinAcentos, fechaHora };