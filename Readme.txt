AGENTE DE IMPRESIÓN NIKA POS
============================

Este programa debe instalarse UNA VEZ en cada computadora que tenga
una impresora térmica conectada (cada caja registradora).

INSTALACIÓN:
1. Copia esta carpeta completa a la PC de la caja, por ejemplo en:
   C:\NikaPrintAgent\

2. Abre una terminal (CMD o PowerShell) dentro de esa carpeta y corre:
   npm install

3. Para iniciarlo manualmente:
   npm start

   Deberías ver: "Agente de impresión Nika POS corriendo en http://localhost:4001"

4. Deja esa ventana abierta mientras uses el sistema de ventas.
   (Más adelante podemos configurarlo para que arranque solo con Windows,
   usando el Programador de Tareas o convirtiéndolo en servicio de Windows)

VERIFICAR QUE FUNCIONA:
Abre un navegador y visita: http://localhost:4001/estado
Debería responder: {"ok":true,"version":"1.0.0"}



