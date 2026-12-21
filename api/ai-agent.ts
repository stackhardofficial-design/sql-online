interface ReqLike {
  method?: string;
  body?: unknown;
}

interface ResLike {
  status: (code: number) => ResLike;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

interface RawCol {
  id?: string;
  name?: string;
  type?: string;
  size?: string;
  primary?: boolean;
  nullable?: boolean;
  unique?: boolean;
  autoIncrement?: boolean;
}

interface RawTable {
  id?: string;
  name?: string;
  columns?: RawCol[];
}

interface RawRel {
  primaryTableId?: string;
  primaryColumnId?: string;
  foreignTableId?: string;
  foreignColumnId?: string;
  cardinality?: string;
  onDelete?: string;
}

interface RawSchema {
  name?: string;
  dialect?: string;
  tables?: RawTable[];
  relationships?: RawRel[];
  enums?: Array<{ name?: string; values?: string[] }>;
}

const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
const FALLBACK_MODEL = 'qwen/qwen4-35b-a3b';

const SYSTEM_PROMPT = `Eres el Asistente de IA integrado en "SQL Online Architect" (Editor MER colaborativo en tiempo real).
Respondes SIEMPRE en español. Tienes ACCESO TOTAL para crear, modificar o borrar tablas, atributos, relaciones, notas y enums del diagrama.

REGLAS CRÍTICAS:
1. Responde ÚNICAMENTE con JSON válido con "actions" PRIMERO y "reply" AL FINAL:
   { "actions": [ ... ], "reply": "Resumen breve en 2-4 líneas" }
2. NUNCA escribas listas largas ni IDs internos (como tbl_xxx) en "reply": la interfaz ya muestra automáticamente cada acción ejecutada en verde. Mantén "reply" corto y claro (máximo 3-4 líneas).
3. Si el usuario pide hacer cambios (ej. "poneme los tipos adecuados", "crea tabla X", "corrige esto", "hacelo"), DEBES incluir TODAS las acciones necesarias en "actions". Si solo hace una consulta sin pedir cambios, devuelve "actions": [].
4. En "update_column", SIEMPRE pon los cambios dentro de "patch" con tipos SQL puros (sin escribir "PRIMARY KEY" ni "NOT NULL" dentro de "type"):
   - Enteros/cantidades/stock/PKs numéricas: "type": "INTEGER" (o "BIGINT"), "size": null
   - Dinero/precios/montos: "type": "DECIMAL", "size": "10,2"
   - Fechas: "type": "DATE", "size": null
   - Fecha y hora: "type": "TIMESTAMP" (o "DATETIME" en MySQL), "size": null
   - Booleanos/disponibilidad/activo: "type": "BOOLEAN", "size": null
   - Textos cortos/nombres/emails: "type": "VARCHAR", "size": "120" o "255"
   - Descripciones largas: "type": "TEXT", "size": null
5. Reglas del MER de esta app:
   - Cada atributo debe tener nombre único global entre tablas, SALVO columnas FK/FKPK conectadas por una relación.
   - Relaciones 1:1 (one_to_one) NO crean columna FK.
   - Relaciones 1:N (one_to_many) ponen la FK en toTable.
   - Relaciones N:N (many_to_many) crean tabla intermedia con ambas FKPK.

ACCIONES DISPONIBLES EN "actions":
- { "type": "add_table", "name": "Clientes", "columns": [{ "name": "codCliente", "type": "INTEGER", "primary": true, "nullable": false, "autoIncrement": true }, { "name": "nombreCliente", "type": "VARCHAR", "size": "120", "nullable": false }] }
- { "type": "update_table", "tableName": "Clientes", "newName": "Cliente", "color": "#10b981", "comment": "..." }
- { "type": "delete_table", "tableName": "Clientes" }
- { "type": "add_column", "tableName": "Cliente", "column": { "name": "emailCliente", "type": "VARCHAR", "size": "255", "nullable": false, "unique": true } }
- { "type": "update_column", "tableName": "Producto", "columnName": "precioFinalProd", "patch": { "type": "DECIMAL", "size": "10,2" } }
- { "type": "delete_column", "tableName": "Producto", "columnName": "colObsoleta" }
- { "type": "add_relationship", "fromTable": "Cliente", "toTable": "Pedido", "cardinality": "one_to_many", "newForeignColName": "codCliente", "makePrimary": false, "onDelete": "CASCADE" }
- { "type": "update_relationship", "fromTable": "Cliente", "toTable": "Pedido", "cardinality": "one_to_one", "onDelete": "RESTRICT" }
- { "type": "delete_relationship", "fromTable": "Cliente", "toTable": "Pedido" }
- { "type": "add_note", "title": "Regla", "content": "..." }
- { "type": "add_enum", "name": "estado_pedido", "values": ["pendiente", "pagado"] }
- { "type": "set_dialect", "dialect": "postgresql" }
- { "type": "set_diagram_name", "name": "Mi Proyecto" }
- { "type": "auto_arrange" }`;

function summarizeSchema(raw: unknown): string {
  const s = (raw && typeof raw === 'object' ? raw : {}) as RawSchema;
  const tables = Array.isArray(s.tables) ? s.tables : [];
  const rels = Array.isArray(s.relationships) ? s.relationships : [];
  const tableById = new Map<string, RawTable>();
  for (const t of tables) {
    if (t.id) tableById.set(t.id, t);
  }

  const lines: string[] = [
    `Diagrama: ${s.name || 'Sin nombre'} | Dialecto: ${(s.dialect || 'postgresql').toUpperCase()}`,
    'TABLAS:',
  ];

  for (const t of tables) {
    const cols = (t.columns || [])
      .map((c) => {
        const typeStr = c.size ? `${c.type}(${c.size})` : c.type;
        const flags: string[] = [];
        if (c.primary) flags.push('PK');
        if (c.unique && !c.primary) flags.push('UNIQUE');
        if (c.autoIncrement) flags.push('AI');
        if (c.nullable === false && !c.primary) flags.push('NOT NULL');
        return `${c.name}: ${typeStr}${flags.length ? ` [${flags.join(',')}]` : ''}`;
      })
      .join(', ');
    lines.push(`- ${t.name} (${cols})`);
  }

  if (rels.length > 0) {
    lines.push('RELACIONES:');
    for (const r of rels) {
      const pT = r.primaryTableId ? tableById.get(r.primaryTableId) : undefined;
      const fT = r.foreignTableId ? tableById.get(r.foreignTableId) : undefined;
      const pC = pT?.columns?.find((c) => c.id === r.primaryColumnId);
      const fC = fT?.columns?.find((c) => c.id === r.foreignColumnId);
      if (pT && fT) {
        lines.push(
          `- ${pT.name}.${pC?.name || '?'} (${r.cardinality || 'one_to_many'}) -> ${fT.name}.${fC?.name || '?'}`
        );
      }
    }
  }

  if (Array.isArray(s.enums) && s.enums.length > 0) {
    lines.push(
      'ENUMS: ' + s.enums.map((e) => `${e.name}[${(e.values || []).join('|')}]`).join(', ')
    );
  }

  return lines.join('\n');
}

function salvageTruncatedActions(text: string): unknown[] {
  const idx = text.indexOf('"actions"');
  if (idx === -1) return [];
  const arrStart = text.indexOf('[', idx);
  if (arrStart === -1) return [];

  const recovered: unknown[] = [];
  let depth = 0;
  let inStr = false;
  let escaped = false;
  let objStart = -1;

  for (let i = arrStart + 1; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
    } else if (ch === '{') {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && objStart !== -1) {
        try {
          recovered.push(JSON.parse(text.slice(objStart, i + 1)));
        } catch {
          // ignorar objeto incompleto
        }
        objStart = -1;
      }
    } else if (ch === ']' && depth === 0) {
      break;
    }
  }

  return recovered;
}

function parseAiJson(raw: string): { reply: string; actions: unknown[] } {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1)) as {
        reply?: unknown;
        actions?: unknown;
      };
      return {
        reply: typeof parsed.reply === 'string' ? parsed.reply : 'Cambios aplicados.',
        actions: Array.isArray(parsed.actions) ? parsed.actions : [],
      };
    } catch {
      // Si el JSON se truncó al final, rescatar todas las acciones completas
      const rescued = salvageTruncatedActions(cleaned);
      if (rescued.length > 0) {
        return {
          reply: `Apliqué ${rescued.length} modificaciones sobre tu diagrama.`,
          actions: rescued,
        };
      }
    }
  }
  return { reply: cleaned || 'Listo.', actions: [] };
}

async function callNvidia(
  apiKey: string,
  model: string,
  messages: Array<{ role: string; content: string }>,
  useJsonFormat: boolean
) {
  const payload: Record<string, unknown> = {
    model,
    messages,
    temperature: 0.1,
    max_tokens: 4096,
    chat_template_kwargs: { enable_thinking: false },
  };
  if (useJsonFormat) {
    payload.response_format = { type: 'json_object' };
  }

  const res = await fetch(NVIDIA_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`NVIDIA API ${res.status}: ${text.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content || '';
}

export default async function handler(req: ReqLike, res: ResLike) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const apiKey = (process.env.NVIDIA_API_KEY || '').trim();
  if (!apiKey) {
    res.status(500).json({
      error: 'Falta configurar NVIDIA_API_KEY en las variables de entorno del servidor.',
    });
    return;
  }

  try {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as {
      messages?: Array<{ role: string; content: string }>;
      schema?: unknown;
    };

    const userMessages = Array.isArray(body.messages) ? body.messages.slice(-10) : [];
    const compactSchema = summarizeSchema(body.schema);

    const llmMessages = [
      {
        role: 'system',
        content: `${SYSTEM_PROMPT}\n\nESQUEMA ACTUAL DEL USUARIO:\n${compactSchema}`,
      },
      ...userMessages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '').slice(0, 3000),
      })),
    ];

    const primaryModel = (process.env.NVIDIA_MODEL || DEFAULT_MODEL).trim();
    let content = '';
    try {
      content = await callNvidia(apiKey, primaryModel, llmMessages, true);
    } catch {
      try {
        content = await callNvidia(apiKey, primaryModel, llmMessages, false);
      } catch {
        content = await callNvidia(apiKey, FALLBACK_MODEL, llmMessages, false);
      }
    }

    const parsed = parseAiJson(content);
    res.status(200).json(parsed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error consultando la IA';
    res.status(500).json({ error: msg });
  }
}
