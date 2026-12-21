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
  onToggle: () => void;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  'Poneme los tipos de datos más adecuados para cada atributo',
  'Revisa mi MER y dime errores o mejoras de normalización',
  'Ordena el diagrama y sugiere relaciones faltantes',
  'Crea una tabla Usuarios con codUsuario, nombreUsuario y emailUsuario',
];

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  open,
  onToggle,
  onClose,
}) => {
  const { schema, undo } = useDiagramStore();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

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
    <div className="fixed right-4 bottom-8 z-50 flex flex-col items-end gap-2.5 pointer-events-none">
      {/* Ventana flotante del chat */}
      {open && (
        <section
          className="pointer-events-auto w-[350px] max-w-[calc(100vw-2rem)] h-[470px] max-h-[calc(100vh-7rem)] rounded-2xl border border-slate-300 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Cabecera */}
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-violet-600 to-indigo-600 text-white flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Sparkles className="w-4 h-4" />
              <span>Asistente IA · MER</span>
              <span className="text-[10px] font-mono font-normal bg-white/20 px-1.5 py-0.5 rounded">
                {schema.tables.length}T · {schema.relationships.length}R
              </span>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  title="Limpiar chat"
                  className="p-1 rounded hover:bg-white/20 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                title="Minimizar"
                className="p-1 rounded hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-3 py-1 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400">
            Acceso total · los cambios se sincronizan en vivo para todos ({schema.dialect.toUpperCase()})
          </div>

          {/* Mensajes */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-3 space-y-3 text-xs select-text"
          >
            {messages.length === 0 ? (
              <div className="space-y-3 pt-1">
                <div className="p-2.5 rounded-lg bg-violet-50/80 dark:bg-violet-950/40 border border-violet-200/70 dark:border-violet-800/60 text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                  Pregúntame sobre tu <strong>MER</strong> o pídeme cambios: todos los usuarios conectados los verán al instante.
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
                      className="w-full text-left px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-violet-400 dark:hover:border-violet-600 hover:bg-violet-50/50 dark:hover:bg-violet-950/30 text-[11px] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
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
                    className={`max-w-[92%] rounded-xl px-3 py-2 leading-relaxed whitespace-pre-wrap ${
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
                            className="flex items-start gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400"
                          >
                            <CheckCircle2 className="w-3 h-3 shrink-0 mt-0.5" />
                            <span className="font-mono">{act}</span>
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
                <span>Aplicando y analizando tu MER...</span>
              </div>
            )}
          </div>

          {/* Entrada */}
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
              placeholder="Ej: Poneme los tipos adecuados..."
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
        </section>
      )}

      {/* Globito flotante abajo a la derecha */}
      <button
        type="button"
        onClick={onToggle}
        title={open ? 'Cerrar Asistente IA' : 'Abrir Asistente IA · MER'}
        className="pointer-events-auto w-12 h-12 rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-xl shadow-violet-600/30 border-2 border-white/80 dark:border-slate-900 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer"
      >
        {open ? <X className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
      </button>
    </div>
  );
};
