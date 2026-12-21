import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { createClient } from '@supabase/supabase-js';
import * as Y from 'yjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DIST_DIR = path.join(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3001);

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

const supabase =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

function sanitizeRoomId(raw) {
  const clean = String(raw || 'default').replace(/[^a-zA-Z0-9_-]/g, '');
  return clean.slice(0, 64) || 'default';
}

function getYjsFile(roomId) {
  return path.join(DATA_DIR, `${sanitizeRoomId(roomId)}.yjs`);
}

function getLegacyJsonFile(roomId) {
  return path.join(DATA_DIR, `${sanitizeRoomId(roomId)}.json`);
}

function populateYDocFromSchema(ydoc, schema) {
  ydoc.transact(() => {
    const meta = ydoc.getMap('meta');
    meta.set('id', schema.id || 'diagram');
    meta.set('name', schema.name || 'Untitled Diagram');
    meta.set('dialect', schema.dialect || 'postgresql');
    meta.set('sqlHeader', schema.sqlHeader || '');

    const tables = ydoc.getMap('tables');
    for (const t of schema.tables || []) tables.set(t.id, t);

    const rels = ydoc.getMap('relationships');
    for (const r of schema.relationships || []) rels.set(r.id, r);

    const notes = ydoc.getMap('notes');
    for (const n of schema.notes || []) notes.set(n.id, n);

    const areas = ydoc.getMap('areas');
    for (const a of schema.areas || []) areas.set(a.id, a);

    const enums = ydoc.getMap('enums');
    for (const e of schema.enums || []) enums.set(e.id, e);
  }, 'bootstrap');
}

function yDocToSchema(ydoc) {
  const meta = ydoc.getMap('meta');
  return {
    id: meta.get('id') || 'diagram',
    name: meta.get('name') || 'Untitled Diagram',
    dialect: meta.get('dialect') || 'postgresql',
    sqlHeader: meta.get('sqlHeader') || '',
    tables: Array.from(ydoc.getMap('tables').values()),
    relationships: Array.from(ydoc.getMap('relationships').values()),
    notes: Array.from(ydoc.getMap('notes').values()),
    areas: Array.from(ydoc.getMap('areas').values()),
    enums: Array.from(ydoc.getMap('enums').values()),
    updatedAt: new Date().toISOString(),
  };
}

function createRoomDoc(roomId) {
  const ydoc = new Y.Doc();
  const yjsFile = getYjsFile(roomId);
  const legacyFile = getLegacyJsonFile(roomId);

  if (fs.existsSync(yjsFile)) {
    try {
      const buf = fs.readFileSync(yjsFile);
      Y.applyUpdate(ydoc, new Uint8Array(buf), 'bootstrap');
    } catch (err) {
      console.error('Error loading Yjs room:', err);
    }
  } else if (fs.existsSync(legacyFile)) {
    try {
      const schema = JSON.parse(fs.readFileSync(legacyFile, 'utf-8'));
      populateYDocFromSchema(ydoc, schema);
      fs.writeFileSync(yjsFile, Buffer.from(Y.encodeStateAsUpdate(ydoc)));
    } catch (err) {
      console.error('Error migrating legacy room:', err);
    }
  }

  // Hidratación asíncrona desde Supabase si está conectado
  if (supabase) {
    supabase
      .from('diagrams')
      .select('yjs_state, schema_json')
      .eq('room_slug', roomId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        if (data.yjs_state) {
          const bytes = Uint8Array.from(Buffer.from(data.yjs_state, 'base64'));
          Y.applyUpdate(ydoc, bytes, 'supabase_bootstrap');
        } else if (data.schema_json && ydoc.getMap('tables').size === 0) {
          populateYDocFromSchema(ydoc, data.schema_json);
        }
      })
      .catch((err) => {
        console.warn('Error cargando sala desde Supabase:', err?.message || err);
      });
  }

  return ydoc;
}

const saveTimers = new Map();
function scheduleSaveRoom(roomId, ydoc) {
  if (saveTimers.has(roomId)) clearTimeout(saveTimers.get(roomId));
  saveTimers.set(
    roomId,
    setTimeout(async () => {
      saveTimers.delete(roomId);
      try {
        const update = Y.encodeStateAsUpdate(ydoc);
        const buf = Buffer.from(update);
        fs.writeFileSync(getYjsFile(roomId), buf);

        if (supabase) {
          const schema = yDocToSchema(ydoc);
          const b64 = buf.toString('base64');
          const { error } = await supabase.rpc('upsert_diagram_state', {
            p_room_slug: roomId,
            p_name: schema.name,
            p_dialect: schema.dialect,
            p_sql_header: schema.sqlHeader || '',
            p_yjs_state: b64,
            p_schema_json: schema,
          });
          if (error) {
            await supabase.from('diagrams').upsert(
              {
                room_slug: roomId,
                name: schema.name,
                dialect: schema.dialect,
                sql_header: schema.sqlHeader || '',
                yjs_state: b64,
                schema_json: schema,
                last_synced_at: new Date().toISOString(),
              },
              { onConflict: 'room_slug' }
            );
          }
        }
      } catch (err) {
        console.error('Error saving Yjs room:', err);
      }
    }, 350)
  );
}

// Mapa de salas: roomId -> { ydoc: Y.Doc, clients: Map<ws, { userId, name, color, selectedTableId }> }
const rooms = new Map();

function getOrCreateRoom(roomId) {
  if (!rooms.has(roomId)) {
    const ydoc = createRoomDoc(roomId);
    const room = { ydoc, clients: new Map() };
    ydoc.on('update', (update, origin) => {
      if (origin !== 'bootstrap' && origin !== 'supabase_bootstrap') {
        scheduleSaveRoom(roomId, ydoc);
      }
      const b64 = Buffer.from(update).toString('base64');
      const excludeWs = origin instanceof WebSocket ? origin : null;
      broadcast(room, { type: 'yjs_update', update: b64 }, excludeWs);
    });
    rooms.set(roomId, room);
  }
  return rooms.get(roomId);
}

function broadcast(room, payload, excludeWs = null) {
  const msg = JSON.stringify(payload);
  for (const [client] of room.clients) {
    if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

function broadcastPeers(room) {
  const peers = Array.from(room.clients.values());
  broadcast(room, { type: 'peers', peers });
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        supabaseConnected: Boolean(supabase),
        activeRooms: rooms.size,
      })
    );
    return;
  }

  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('SQL Online Yjs Server activo (0-delay).');
    return;
  }

  const reqPath = (req.url || '/').split('?')[0];
  let filePath = path.join(DIST_DIR, reqPath === '/' ? 'index.html' : reqPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

// perMessageDeflate: false evita latencia de compresión zlib en mensajes pequeños (cursores/deltas CRDT = 0 delay)
const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', `http://${req.headers.host}`);
  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }
  // Desactivar algoritmo de Nagle en TCP para envío inmediato de paquetes (0 delay)
  socket.setNoDelay(true);

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req, url);
  });
});

wss.on('connection', (ws, _req, url) => {
  const roomId = sanitizeRoomId(url.searchParams.get('room'));
  const userId = url.searchParams.get('userId') || Math.random().toString(36).slice(2, 9);
  const name = (url.searchParams.get('name') || 'Invitado').slice(0, 24);
  const color = url.searchParams.get('color') || '#3b82f6';

  const room = getOrCreateRoom(roomId);
  room.clients.set(ws, { userId, name, color, selectedTableId: null });

  const hasContent =
    room.ydoc.getMap('tables').size > 0 || room.ydoc.getMap('meta').has('name');

  // Enviar estado CRDT completo al cliente que acaba de entrar
  const fullUpdate = Buffer.from(Y.encodeStateAsUpdate(room.ydoc)).toString('base64');
  ws.send(
    JSON.stringify({
      type: 'yjs_init',
      roomId,
      hasContent,
      update: fullUpdate,
      peers: Array.from(room.clients.values()),
    })
  );

  broadcastPeers(room);

  ws.on('message', (raw) => {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (data.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong' }));
      return;
    }

    if (data.type === 'yjs_update' && typeof data.update === 'string') {
      try {
        const bytes = Uint8Array.from(Buffer.from(data.update, 'base64'));
        Y.applyUpdate(room.ydoc, bytes, ws);
      } catch (err) {
        console.error('Error applying Yjs update:', err);
      }
      return;
    }

    if (data.type === 'presence_update') {
      const peer = room.clients.get(ws);
      if (peer) {
        if (typeof data.name === 'string') peer.name = data.name.slice(0, 24) || 'Invitado';
        if (data.selectedTableId !== undefined) peer.selectedTableId = data.selectedTableId;
        broadcastPeers(room);
      }
      return;
    }

    if (data.type === 'cursor') {
      const peer = room.clients.get(ws);
      const currentName = peer?.name || name;
      if (
        peer &&
        data.selectedTableId !== undefined &&
        peer.selectedTableId !== data.selectedTableId
      ) {
        peer.selectedTableId = data.selectedTableId;
        broadcastPeers(room);
      }
      broadcast(
        room,
        {
          type: 'cursor',
          userId,
          name: currentName,
          color,
          x: data.x,
          y: data.y,
          selectedTableId: data.selectedTableId || null,
        },
        ws
      );
    }
  });

  ws.on('close', () => {
    room.clients.delete(ws);
    broadcastPeers(room);
    broadcast(room, { type: 'cursor_leave', userId });
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(
    `SQL Online Yjs server (0-delay) listening on http://0.0.0.0:${PORT} | Supabase: ${
      supabase ? 'CONECTADO' : 'pendiente de credenciales (.env)'
    }`
  );
});
