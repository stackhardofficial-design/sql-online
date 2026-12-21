import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import * as Y from 'yjs';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useDiagramStore } from '../store/useDiagramStore';
import type {
  DatabaseDialect,
  DiagramSchema,
  EnumItem,
  NoteItem,
  Relationship,
  SubjectArea,
  Table,
} from '../types/schema';

export interface PeerInfo {
  userId: string;
  name: string;
  color: string;
  selectedTableId?: string | null;
}

export interface RemoteCursor extends PeerInfo {
  x: number;
  y: number;
}

export type SyncTransport = 'supabase' | 'ws' | 'offline';

const PEER_COLORS = [
  '#2563eb',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
];

function sanitizeRoomId(raw: string | null): string | null {
  if (!raw) return null;
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean || null;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    bin += String.fromCharCode(...sub);
  }
  return btoa(bin);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function shallowEqualJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

function syncMapById<T extends { id: string }>(ymap: Y.Map<T>, items: T[]) {
  const nextIds = new Set(items.map((i) => i.id));
  for (const key of Array.from(ymap.keys())) {
    if (!nextIds.has(key)) {
      ymap.delete(key);
    }
  }
  for (const item of items) {
    const existing = ymap.get(item.id);
    if (!existing || !shallowEqualJson(existing, item)) {
      ymap.set(item.id, item);
    }
  }
}

export function syncSchemaToYDoc(ydoc: Y.Doc, schema: DiagramSchema, origin: string) {
  ydoc.transact(() => {
    const meta = ydoc.getMap<string>('meta');
    if (meta.get('id') !== schema.id) meta.set('id', schema.id);
    if (meta.get('name') !== schema.name) meta.set('name', schema.name);
    if (meta.get('dialect') !== schema.dialect) meta.set('dialect', schema.dialect);
    if (meta.get('sqlHeader') !== schema.sqlHeader) meta.set('sqlHeader', schema.sqlHeader);

    syncMapById(ydoc.getMap<Table>('tables'), schema.tables);
    syncMapById(ydoc.getMap<Relationship>('relationships'), schema.relationships);
    syncMapById(ydoc.getMap<NoteItem>('notes'), schema.notes);
    syncMapById(ydoc.getMap<SubjectArea>('areas'), schema.areas);
    syncMapById(ydoc.getMap<EnumItem>('enums'), schema.enums);
  }, origin);
}

export function yDocToSchema(ydoc: Y.Doc): DiagramSchema {
  const meta = ydoc.getMap<string>('meta');
  return {
    id: meta.get('id') || 'diagram',
    name: meta.get('name') || 'Untitled Diagram',
    dialect: (meta.get('dialect') as DatabaseDialect) || 'postgresql',
    sqlHeader: meta.get('sqlHeader') || '',
    tables: Array.from(ydoc.getMap<Table>('tables').values()),
    relationships: Array.from(ydoc.getMap<Relationship>('relationships').values()),
    notes: Array.from(ydoc.getMap<NoteItem>('notes').values()),
    areas: Array.from(ydoc.getMap<SubjectArea>('areas').values()),
    enums: Array.from(ydoc.getMap<EnumItem>('enums').values()),
    updatedAt: new Date().toISOString(),
  };
}

function getOrCreateLocalIdentity(): PeerInfo {
  let userId = localStorage.getItem('sql-online-uid');
  if (!userId) {
    userId = Math.random().toString(36).slice(2, 10);
    localStorage.setItem('sql-online-uid', userId);
  }
  let name = localStorage.getItem('sql-online-uname');
  if (!name) {
    name = `Dev-${userId.slice(0, 4)}`;
    localStorage.setItem('sql-online-uname', name);
  }
  let color = localStorage.getItem('sql-online-ucolor');
  if (!color) {
    color = PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)];
    localStorage.setItem('sql-online-ucolor', color);
  }
  return { userId, name, color };
}

function getRoomFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return sanitizeRoomId(params.get('room'));
}

export function useCollaboration() {
  const [roomId, setRoomId] = useState<string | null>(() => getRoomFromUrl());
  const [identity, setIdentity] = useState<PeerInfo>(() => getOrCreateLocalIdentity());
  const [connected, setConnected] = useState(false);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [cursors, setCursors] = useState<Record<string, RemoteCursor>>({});
  const transport: SyncTransport = !roomId
    ? 'offline'
    : isSupabaseConfigured && supabase
      ? 'supabase'
      : 'ws';

  const wsRef = useRef<WebSocket | null>(null);
  const supaChannelRef = useRef<RealtimeChannel | null>(null);
  const ydocRef = useRef<Y.Doc | null>(null);
  const isApplyingRemoteRef = useRef(false);
  const identityRef = useRef<PeerInfo>(identity);
  const lastCursorSentRef = useRef(0);
  const pendingCursorRafRef = useRef<number | null>(null);
  const latestCursorPayloadRef = useRef<{
    x: number;
    y: number;
    selectedTableId: string | null;
  } | null>(null);
  const lastSelectedSentRef = useRef<string | null>(null);
  const dbSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    identityRef.current = identity;
  }, [identity]);

  const applyRemoteUpdate = useCallback((ydoc: Y.Doc, b64Update: string) => {
    try {
      isApplyingRemoteRef.current = true;
      Y.applyUpdate(ydoc, base64ToUint8(b64Update), 'remote');
      useDiagramStore.getState().loadSchema(yDocToSchema(ydoc), false, true);
    } finally {
      isApplyingRemoteRef.current = false;
    }
  }, []);

  // Persistencia asíncrona en Supabase PostgreSQL (sin bloquear el hilo ni el canal 0-delay)
  const schedulePersistToSupabase = useCallback((activeRoom: string, ydoc: Y.Doc) => {
    if (!supabase) return;
    if (dbSaveTimerRef.current) clearTimeout(dbSaveTimerRef.current);

    dbSaveTimerRef.current = setTimeout(async () => {
      dbSaveTimerRef.current = null;
      if (!supabase) return;
      try {
        const currentSchema = useDiagramStore.getState().schema;
        const yjsStateB64 = uint8ToBase64(Y.encodeStateAsUpdate(ydoc));
        const me = identityRef.current;

        const { error: rpcError } = await supabase.rpc('upsert_diagram_state', {
          p_room_slug: activeRoom,
          p_name: currentSchema.name,
          p_dialect: currentSchema.dialect,
          p_sql_header: currentSchema.sqlHeader || '',
          p_yjs_state: yjsStateB64,
          p_schema_json: currentSchema,
          p_client_uid: me.userId,
          p_client_name: me.name,
          p_client_color: me.color,
        });

        if (rpcError) {
          // Fallback directo a la tabla diagrams si el RPC aún no fue ejecutado
          await supabase.from('diagrams').upsert(
            {
              room_slug: activeRoom,
              name: currentSchema.name,
              dialect: currentSchema.dialect,
              sql_header: currentSchema.sqlHeader || '',
              yjs_state: yjsStateB64,
              schema_json: currentSchema,
              last_synced_at: new Date().toISOString(),
            },
            { onConflict: 'room_slug' }
          );
        }
      } catch (err) {
        console.warn('[SQL Online] Error guardando snapshot en Supabase:', err);
      }
    }, 450);
  }, []);

  const updateName = useCallback((newName: string) => {
    const clean = newName.trim().slice(0, 24) || 'Invitado';
    localStorage.setItem('sql-online-uname', clean);
    setIdentity((prev) => {
      const updated = { ...prev, name: clean };
      identityRef.current = updated;
      return updated;
    });

    if (supaChannelRef.current) {
      const selectedTableId = useDiagramStore.getState().selectedTableId;
      void supaChannelRef.current.track({
        userId: identityRef.current.userId,
        name: clean,
        color: identityRef.current.color,
        selectedTableId,
      });
    }

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'presence_update', name: clean }));
    }
  }, []);

  const ensureRoomUrl = useCallback((): string => {
    let current = getRoomFromUrl();
    if (!current) {
      current = `room-${Math.random().toString(36).slice(2, 9)}`;
      const url = new URL(window.location.href);
      url.searchParams.set('room', current);
      window.history.replaceState({}, '', url.toString());
      setRoomId(current);
    }
    return window.location.href;
  }, []);

  useEffect(() => {
    if (!roomId) return;

    const ydoc = new Y.Doc();
    ydocRef.current = ydoc;
    let disposed = false;

    // BroadcastChannel local entre pestañas del mismo navegador (0.0ms latencia local)
    const localTabBus =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(`sql-online-room-${roomId}`)
        : null;

    if (localTabBus) {
      localTabBus.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.senderId === identityRef.current.userId) return;
        if (msg.type === 'yjs_update' && typeof msg.update === 'string') {
          applyRemoteUpdate(ydoc, msg.update);
        } else if (msg.type === 'cursor') {
          setCursors((prev) => ({
            ...prev,
            [msg.userId]: msg.cursor,
          }));
        }
      };
    }

    // Enviar updates locales de Yjs inmediatamente sin debounce (0-delay)
    const onYDocUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote') return;
      const b64 = uint8ToBase64(update);

      // 1. Pestañas locales (0ms)
      localTabBus?.postMessage({
        type: 'yjs_update',
        senderId: identityRef.current.userId,
        update: b64,
      });

      // 2. Supabase Realtime WebSocket directo (ack: false => 0 bloqueo, latencia mínima)
      if (supaChannelRef.current) {
        void supaChannelRef.current.send({
          type: 'broadcast',
          event: 'yjs_update',
          payload: {
            senderId: identityRef.current.userId,
            update: b64,
          },
        });
        schedulePersistToSupabase(roomId, ydoc);
      }

      // 3. Servidor WS Node dedicado (modo dev / self-hosted)
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'yjs_update', update: b64 }));
      }
    };
    ydoc.on('update', onYDocUpdate);

    // Sincronizar cambios locales del store Zustand hacia el Y.Doc de forma síncrona
    const unsubStore = useDiagramStore.subscribe((state, prevState) => {
      if (state.selectedTableId !== prevState.selectedTableId) {
        lastSelectedSentRef.current = state.selectedTableId;
        if (supaChannelRef.current) {
          void supaChannelRef.current.track({
            userId: identityRef.current.userId,
            name: identityRef.current.name,
            color: identityRef.current.color,
            selectedTableId: state.selectedTableId,
          });
        }
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'presence_update',
              selectedTableId: state.selectedTableId,
            })
          );
        }
      }

      if (isApplyingRemoteRef.current) return;
      if (state.schema === prevState.schema) return;
      syncSchemaToYDoc(ydoc, state.schema, 'local');
    });

    // Sincronización inmediata y atómica disparada por el Agente de IA
    // (envía el estado completo en un solo paquete para evitar throttling en lotes grandes)
    const onForceSyncNow = () => {
      const currentSchema = useDiagramStore.getState().schema;
      syncSchemaToYDoc(ydoc, currentSchema, 'local');
      const fullB64 = uint8ToBase64(Y.encodeStateAsUpdate(ydoc));

      localTabBus?.postMessage({
        type: 'yjs_update',
        senderId: identityRef.current.userId,
        update: fullB64,
      });

      if (supaChannelRef.current) {
        void supaChannelRef.current.send({
          type: 'broadcast',
          event: 'yjs_update',
          payload: {
            senderId: identityRef.current.userId,
            update: fullB64,
          },
        });
        schedulePersistToSupabase(roomId, ydoc);
      }

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'yjs_update', update: fullB64 }));
      }
    };
    window.addEventListener('sql-online:sync-now', onForceSyncNow);

    // =========================================================================
    // MODO A: SUPABASE REALTIME + POSTGRESQL (Ideal para Vercel + 0 Delay)
    // =========================================================================
    if (isSupabaseConfigured && supabase) {
      const sb = supabase;
      const channel = sb.channel(`sql-room:${roomId}`, {
        config: {
          broadcast: { self: false, ack: false },
          presence: { key: identityRef.current.userId },
        },
      });
      supaChannelRef.current = channel;

      const syncPresenceState = () => {
        const state = channel.presenceState<PeerInfo>();
        const list: PeerInfo[] = [];
        const activeIds = new Set<string>();

        for (const entries of Object.values(state)) {
          if (entries && entries.length > 0) {
            const p = entries[0];
            if (p.userId) {
              activeIds.add(p.userId);
              list.push({
                userId: p.userId,
                name: p.name || 'Invitado',
                color: p.color || '#2563eb',
                selectedTableId: p.selectedTableId ?? null,
              });
            }
          }
        }
        setPeers(list);
        setCursors((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const uidKey of Object.keys(next)) {
            if (!activeIds.has(uidKey)) {
              delete next[uidKey];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      };

      channel
        .on('presence', { event: 'sync' }, syncPresenceState)
        .on('presence', { event: 'leave' }, ({ key }) => {
          if (!key) return;
          setCursors((prev) => {
            if (!(key in prev)) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
          });
        })
        // Delta CRDT en vivo entre usuarios conectados
        .on('broadcast', { event: 'yjs_update' }, ({ payload }) => {
          if (!payload || payload.senderId === identityRef.current.userId) return;
          if (typeof payload.update === 'string') {
            applyRemoteUpdate(ydoc, payload.update);
          }
        })
        // Handshake P2P instantáneo cuando entra un compañero nuevo (cubre updates aún no guardados en DB)
        .on('broadcast', { event: 'yjs_sync_req' }, ({ payload }) => {
          if (!payload || payload.senderId === identityRef.current.userId) return;
          const hasData = ydoc.getMap('tables').size > 0 || ydoc.getMap('meta').has('name');
          if (!hasData) return;
          const fullB64 = uint8ToBase64(Y.encodeStateAsUpdate(ydoc));
          void channel.send({
            type: 'broadcast',
            event: 'yjs_sync_res',
            payload: {
              targetId: payload.senderId,
              senderId: identityRef.current.userId,
              update: fullB64,
            },
          });
        })
        .on('broadcast', { event: 'yjs_sync_res' }, ({ payload }) => {
          if (!payload || payload.targetId !== identityRef.current.userId) return;
          if (typeof payload.update === 'string') {
            applyRemoteUpdate(ydoc, payload.update);
          }
        })
        // Cursores a 60fps sin escritura en DB
        .on('broadcast', { event: 'cursor' }, ({ payload }) => {
          if (!payload || payload.userId === identityRef.current.userId) return;
          setCursors((prev) => ({
            ...prev,
            [payload.userId]: {
              userId: payload.userId,
              name: payload.name,
              color: payload.color,
              x: payload.x,
              y: payload.y,
              selectedTableId: payload.selectedTableId ?? null,
            },
          }));
        });

      const bootstrapRoomFromDb = async () => {
        if (!supabase || disposed) return;
        try {
          const { data } = await supabase
            .from('diagrams')
            .select('yjs_state, schema_json')
            .eq('room_slug', roomId)
            .maybeSingle();

          if (disposed) return;

          if (data?.yjs_state) {
            applyRemoteUpdate(ydoc, data.yjs_state);
          } else if (data?.schema_json && typeof data.schema_json === 'object') {
            const remoteSchema = data.schema_json as DiagramSchema;
            isApplyingRemoteRef.current = true;
            syncSchemaToYDoc(ydoc, remoteSchema, 'remote');
            useDiagramStore.getState().loadSchema(remoteSchema, false, true);
            isApplyingRemoteRef.current = false;
          } else {
            // Sala nueva: sembrar con el diagrama actual y persistir en Supabase
            syncSchemaToYDoc(ydoc, useDiagramStore.getState().schema, 'local');
            schedulePersistToSupabase(roomId, ydoc);
          }
        } catch (err) {
          console.warn('[SQL Online] No se pudo cargar estado inicial desde Supabase:', err);
          syncSchemaToYDoc(ydoc, useDiagramStore.getState().schema, 'local');
        }
      };

      void bootstrapRoomFromDb();

      channel.subscribe(async (status) => {
        if (disposed) return;
        if (status === 'SUBSCRIBED') {
          setConnected(true);
          await channel.track({
            userId: identityRef.current.userId,
            name: identityRef.current.name,
            color: identityRef.current.color,
            selectedTableId: useDiagramStore.getState().selectedTableId,
          });
          // Pedir a cualquier par activo su último estado en memoria (0 pérdida)
          void channel.send({
            type: 'broadcast',
            event: 'yjs_sync_req',
            payload: { senderId: identityRef.current.userId },
          });
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnected(false);
        }
      });

      return () => {
        disposed = true;
        if (dbSaveTimerRef.current) clearTimeout(dbSaveTimerRef.current);
        if (pendingCursorRafRef.current) cancelAnimationFrame(pendingCursorRafRef.current);
        unsubStore();
        window.removeEventListener('sql-online:sync-now', onForceSyncNow);
        ydoc.off('update', onYDocUpdate);
        ydoc.destroy();
        localTabBus?.close();
        supaChannelRef.current = null;
        void sb.removeChannel(channel);
      };
    }

    // =========================================================================
    // MODO B: SERVIDOR WEBSOCKET NODE DEDICADO (Fallback local / VITE_WS_URL)
    // =========================================================================
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connectWs = () => {
      if (disposed) return;
      const customWsBase = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const baseWs = customWsBase || `${proto}//${window.location.host}/ws`;
      const me = identityRef.current;
      const sep = baseWs.includes('?') ? '&' : '?';
      const wsUrl = `${baseWs}${sep}room=${encodeURIComponent(
        roomId
      )}&userId=${encodeURIComponent(me.userId)}&name=${encodeURIComponent(
        me.name
      )}&color=${encodeURIComponent(me.color)}`;

      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setConnected(false);
        return;
      }
      wsRef.current = ws;
      // Desactivar buffering Nagle cuando el navegador lo permita
      ws.binaryType = 'arraybuffer';

      ws.onopen = () => {
        setConnected(true);
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        let data;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (data.type === 'pong') return;

        if (data.type === 'yjs_init') {
          setPeers(data.peers || []);
          if (data.hasContent && data.update) {
            applyRemoteUpdate(ydoc, data.update);
          } else {
            syncSchemaToYDoc(ydoc, useDiagramStore.getState().schema, 'local');
          }
        } else if (data.type === 'yjs_update' && typeof data.update === 'string') {
          applyRemoteUpdate(ydoc, data.update);
        } else if (data.type === 'peers') {
          setPeers(data.peers || []);
        } else if (data.type === 'cursor') {
          setCursors((prev) => ({
            ...prev,
            [data.userId]: {
              userId: data.userId,
              name: data.name,
              color: data.color,
              x: data.x,
              y: data.y,
              selectedTableId: data.selectedTableId,
            },
          }));
        } else if (data.type === 'cursor_leave') {
          setCursors((prev) => {
            const next = { ...prev };
            delete next[data.userId];
            return next;
          });
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        wsRef.current = null;
        if (!disposed) {
          reconnectTimer = setTimeout(connectWs, 1200);
        }
      };
    };

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (pendingCursorRafRef.current) cancelAnimationFrame(pendingCursorRafRef.current);
      unsubStore();
      window.removeEventListener('sql-online:sync-now', onForceSyncNow);
      ydoc.off('update', onYDocUpdate);
      ydoc.destroy();
      localTabBus?.close();
      wsRef.current?.close();
    };
  }, [roomId, applyRemoteUpdate, schedulePersistToSupabase]);

  // Envío de cursor sincronizado al frame rate (60fps / ~16ms) sin lag ni pérdida del último punto
  const flushCursor = useCallback(() => {
    pendingCursorRafRef.current = null;
    const payload = latestCursorPayloadRef.current;
    if (!payload) return;

    lastCursorSentRef.current = performance.now();
    const me = identityRef.current;
    const roundedX = Math.round(payload.x * 10) / 10;
    const roundedY = Math.round(payload.y * 10) / 10;

    if (supaChannelRef.current) {
      void supaChannelRef.current.send({
        type: 'broadcast',
        event: 'cursor',
        payload: {
          userId: me.userId,
          name: me.name,
          color: me.color,
          x: roundedX,
          y: roundedY,
          selectedTableId: payload.selectedTableId,
        },
      });
    }

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'cursor',
          x: roundedX,
          y: roundedY,
          selectedTableId: payload.selectedTableId,
        })
      );
    }
  }, []);

  const sendCursor = useCallback(
    (x: number, y: number, selectedTableId?: string | null) => {
      latestCursorPayloadRef.current = {
        x,
        y,
        selectedTableId: selectedTableId || null,
      };

      const now = performance.now();
      if (now - lastCursorSentRef.current >= 16) {
        if (pendingCursorRafRef.current) {
          cancelAnimationFrame(pendingCursorRafRef.current);
          pendingCursorRafRef.current = null;
        }
        flushCursor();
      } else if (!pendingCursorRafRef.current) {
        pendingCursorRafRef.current = requestAnimationFrame(flushCursor);
      }
    },
    [flushCursor]
  );

  return {
    roomId,
    identity,
    connected: Boolean(roomId && connected),
    transport,
    peers: roomId ? peers : [],
    cursors: roomId ? Object.values(cursors) : [],
    ensureRoomUrl,
    updateName,
    sendCursor,
  };
}
