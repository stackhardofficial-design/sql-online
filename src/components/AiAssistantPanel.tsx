import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Send,
  X,
  Trash2,
  Loader2,
  CheckCircle2,
  Undo2,
  AlertCircle,
} from 'lucide-react';
import { useDiagramStore } from '../store/useDiagramStore';
import { executeAiActions, type AiAction } from '../utils/aiActions';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  appliedActions?: string[];
  error?: boolean;
}

interface AiAssistantPanelProps {
  open: boolean;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  'Revisa mi MER y dime errores o mejoras de normalización',
  'Crea una tabla Usuarios con codUsuario, nombreUsuario y emailUsuario',
  'Ordena el diagrama y sugiere relaciones faltantes',
  'Agrega una tabla Auditoria relacionada con mis entidades',
];

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({ open, onClose }) => {
  const { schema, undo } = useDiagramStore();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [panelWidth, setPanelWidth] = useState(320);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  if (!open) return null;

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = panelWidth;
    const onMove = (ev: MouseEvent) => {
      setPanelWidth(Math.min(520, Math.max(260, startW - (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `m_${Date.now()}_u`,
      role: 'user',
      content: text,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/ai-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schema: useDiagramStore.getState().schema,
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        actions?: AiAction[];
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || `Error ${res.status} al consultar la IA`);
      }

      const applied = Array.isArray(data.actions) ? executeAiActions(data.actions) : [];

      setMessages((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}_a`,
          role: 'assistant',
          content: data.reply || 'Listo.',
          appliedActions: applied.length > 0 ? applied : undefined,
        },
      ]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'No se pudo conectar con la IA.';
      setMessages((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}_e`,
          role: 'assistant',
          content: errMsg,
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside
      style={{ width: panelWidth }}
      className="relative shrink-0 border-l border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full select-none z-20"
    >
      {/* Tirador izquierdo para redimensionar */}
      <div
        onMouseDown={startResize}
        title="Arrastra para redimensionar el panel de IA"
        className="absolute top-0 left-0 bottom-0 w-1.5 cursor-col-resize hover:bg-violet-500/40 transition-colors z-30"
      />

      {/* Cabecera */}
      <div className="px-3 py-1.5 border-b border-slate-300 dark:border-slate-800 bg-gradient-to-r from-violet-600/10 to-blue-600/10 dark:from-violet-950/60 dark:to-slate-950 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300">
          <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
          <span>Asistente IA · MER</span>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              title="Limpiar chat"
              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Cerrar panel IA"
            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Contexto compacto */}
      <div className="px-3 py-1 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
        <span>Acceso total al MER ({schema.dialect.toUpperCase()})</span>
        <span className="font-mono">
          {schema.tables.length}T · {schema.relationships.length}R
        </span>
      </div>

      {/* Mensajes */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-3 space-y-3 text-xs select-text"
      >
        {messages.length === 0 ? (
          <div className="space-y-3 pt-2">
            <div className="p-2.5 rounded-lg bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-800/60 text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
              Pregúntame sobre tu <strong>MER</strong>, pídeme sugerencias de normalización o dime qué{' '}
              <strong>tablas, atributos o relaciones</strong> crear, modificar o borrar.
            </div>
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Sugerencias rápidas
              </div>
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="w-full text-left px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 hover:border-violet-400 dark:hover:border-violet-600 hover:bg-violet-50/50 dark:hover:bg-violet-950/30 text-[11px] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[92%] rounded-lg px-2.5 py-2 leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : m.error
                      ? 'bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300'
                      : 'bg-slate-100 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700/80'
                }`}
              >
                {m.error && (
                  <div className="flex items-center gap-1 font-semibold mb-1 text-[11px]">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" /> Error
                  </div>
                )}
                {m.content}

                {m.appliedActions && m.appliedActions.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-slate-300/60 dark:border-slate-700 space-y-1">
                    {m.appliedActions.map((act, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400"
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>{act}</span>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={undo}
                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 cursor-pointer"
                    >
                      <Undo2 className="w-3 h-3" /> Deshacer último cambio
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 text-[11px] text-violet-600 dark:text-violet-400 px-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Analizando tu MER...</span>
          </div>
        )}
      </div>

      {/* Caja de entrada */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="p-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex items-end gap-1.5"
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void sendMessage();
            }
          }}
          rows={2}
          placeholder="Ej: Agrega tabla Cliente 1:N con Pedido..."
          className="flex-1 text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:border-violet-500 resize-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          title="Enviar (Enter)"
          className="p-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-45 text-white cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
};
