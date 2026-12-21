# Investigación y Arquitectura: Colaboración en Tiempo Real en SQL Online

## 1. Diagnóstico del problema anterior
Al probar la primera versión compartida a través de Cloudflare Tunnel, detectamos **4 causas raíz** por las que la colaboración no se sentía fluida ni confiable:

1. **Sobrescritura completa (`Last-Write-Wins` de todo el JSON):**
   Cada vez que un usuario movía una tabla o editaba una columna, el cliente enviaba el objeto `schema` entero. Si 2 personas editaban tablas distintas al mismo segundo, la última actualización en llegar pisaba el trabajo de la otra.
2. **Cortes silenciosos de WebSocket por inactividad:**
   Proxies como Cloudflare Tunnel y Vite dev proxy cierran sockets WebSocket si no hay tráfico durante ~60–100 segundos (`Error: write ECONNABORTED`). Sin un *heartbeat* (`ping`/`pong`), el cliente quedaba desconectado sin enterarse.
3. **Desincronización de salas (`localhost` vs URL pública):**
   Si se trabajaba en `localhost` sin parámetro `?room=...` y luego se abría el enlace externo, el navegador generaba una sala nueva vacía en vez de unirse a la existente.
4. **Presencia parcial:**
   Faltaba ver qué tabla estaba seleccionando/editando cada compañero en tiempo real y actualizar el nombre visible sin reiniciar el socket.

---

## 2. Comparativa de tecnologías para tiempo real

| Enfoque | Ventajas | Desventajas | Veredicto |
| :--- | :--- | :--- | :--- |
| **JSON completo (anterior)** | Muy simple de programar | Pérdida de datos al editar 2 personas a la vez; payload grande | Descartado |
| **OT (Operational Transformation)** | Usado en Google Docs | Requiere servidor central complejo para transformar índices | Complejo para grafos/tablas |
| **CRDT con Yjs (`yjs`)** | Fusión matemática libre de conflictos por entidad/campo; deltas binarios mínimos; funciona offline y reconecta solo | Requiere mapear el store a `Y.Map` | **Elegido (Estándar de la industria)** |

---

## 3. Arquitectura implementada con Yjs + WebSocket Persistente

### A. Modelo CRDT granular (`Y.Doc`)
En lugar de sincronizar un único JSON gigante, el diagrama se divide en mapas independientes dentro de un `Y.Doc`:
* `meta` (`Y.Map`): `name`, `dialect`, `sqlHeader`.
* `tables` (`Y.Map<id, Table>`): cada tabla tiene su propia entrada por `id`. Mover `users` no toca `orders`.
* `relationships` (`Y.Map<id, Relationship>`): cada relación se sincroniza por separado.
* `notes`, `areas`, `enums` (`Y.Map`): cada elemento es independiente.

Cuando alguien edita una tabla o mueve un nodo, solo se calcula el diff contra el `Y.Doc` local y se transmite un **delta binario compacto** (`Y.encodeStateAsUpdate`).

### B. Servidor WebSocket con Heartbeat y Persistencia (`server/index.js`)
* Mantiene un `Y.Doc` en memoria por cada sala (`?room=<id>`).
* **Sincronización inicial garantizada:** al conectarse un cliente, intercambia el *State Vector* con el servidor y recibe exactamente las actualizaciones que le faltan (incluso si estuvo desconectado o entró días después).
* **Persistencia en disco:** cada actualización se guarda de forma debounced en `server/data/<roomId>.yjs` (estado binario CRDT), haciendo que el enlace dure **para siempre** aunque se reinicie el servidor.
* **Heartbeat cada 20s:** el cliente envía `ping` y el servidor responde `pong`, manteniendo vivo el túnel de Cloudflare / HTTPS sin cortes.

### C. Presencia, Cursores y Selección en vivo
* **Cursores en tiempo real:** posición `(x, y)` en coordenadas del mundo del canvas (funciona igual sin importar el zoom o pan de cada persona).
* **Resaltado de tabla activa:** si un compañero selecciona una tabla, los demás ven un borde de su color con su etiqueta de nombre arriba de esa tabla.
* **Cambio de nombre instantáneo:** cambiar tu nombre en la barra superior actualiza tu presencia en vivo sin reconectar.
