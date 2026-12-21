interface ReqLike {
  method?: string;
  body?: unknown;
}

interface ResLike {
  status: (code: number) => ResLike;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const NVIDIA_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions';
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
const FALLBACK_MODEL = 'qwen/qwen4-35b-a3b';

const SYSTEM_PROMPT = `Eres el Asistente de IA integrado en "SQL Online Architect" (Editor MER colaborativo en tiempo real).
Respondes SIEMPRE en español, de forma clara, concisa y práctica.
Tienes ACCESO TOTAL al diagrama MER / base de datos del usuario: puedes responder dudas, sugerir mejoras de normalización (1FN, 2FN, 3FN), detectar errores de modelado, Y ejecutar acciones directas para crear, modificar o borrar tablas, atributos, relaciones, enums, notas o reordenar el diagrama.

REGLAS DEL MODELO MER DE ESTA APP:
- Cada atributo de entidad debe tener un nombre único global entre tablas, SALVO las columnas FK / FKPK conectadas por una relación (que heredan el nombre de la PK referenciada).
- En relaciones 1:1 (one_to_one) NO se crea columna FK.
- En relaciones 1:N (one_to_many) la FK va en toTable (lado muchos).
- En relaciones N:N (many_to_many) se crea automáticamente una tabla intermedia con ambas FKPK.
- IMPORTANTE: Cuando uses "update_column" para cambiar el tipo de dato, SIEMPRE incluye los campos nuevos dentro de "patch" (ej: { "type": "update_column", "tableName": "Producto", "columnName": "precioFinalProd", "patch": { "type": "DECIMAL", "size": "10,2" } }). Nunca devuelvas "patch" vacío.
- Para cantidades/stocks usa INTEGER, para dinero/precios DECIMAL con size "10,2", para fechas DATE, para fecha y hora TIMESTAMP (o DATETIME en MySQL), para booleanos BOOLEAN, para textos largos TEXT, para nombres cortos VARCHAR con size "120" o "255".
- Si el usuario solo hace una pregunta o pide una revisión/sugerencia sin pedir cambios, devuelve "actions": [].
- Si el usuario pide crear, modificar o borrar algo (o dice "hacelo", "aplica los cambios", "poneme los tipos"), devuelve las acciones EXACTAS en "actions" para que se ejecuten en tiempo real y todos los usuarios conectados las vean inmediatamente.

DEBES RESPONDER ÚNICAMENTE CON UN OBJETO JSON VÁLIDO (sin bloques markdown, sin texto fuera del JSON) con esta estructura exacta:
{
  "reply": "Explicación clara y concisa en español para el usuario",
  "actions": [
    // Lista opcional de acciones a ejecutar sobre el diagrama:
    // { "type": "add_table", "name": "Clientes", "color": "#3b82f6", "columns": [{ "name": "codCliente", "type": "INTEGER", "primary": true, "nullable": false, "autoIncrement": true }, { "name": "nombreCliente", "type": "VARCHAR", "size": "120", "nullable": false }] }
    // { "type": "update_table", "tableName": "Clientes", "newName": "Cliente", "color": "#10b981", "comment": "..." }
    // { "type": "delete_table", "tableName": "Clientes" }
    // { "type": "add_column", "tableName": "Cliente", "column": { "name": "emailCliente", "type": "VARCHAR", "size": "255", "nullable": false, "unique": true } }
    // { "type": "update_column", "tableName": "Cliente", "columnName": "emailCliente", "patch": { "name": "correoCliente", "type": "VARCHAR", "size": "180", "primary": false, "nullable": true } }
    // { "type": "delete_column", "tableName": "Cliente", "columnName": "correoCliente" }
    // { "type": "add_relationship", "fromTable": "Cliente", "toTable": "Pedido", "cardinality": "one_to_many", "newForeignColName": "codCliente", "makePrimary": false, "onDelete": "CASCADE" }
    // { "type": "update_relationship", "fromTable": "Cliente", "toTable": "Pedido", "cardinality": "one_to_one", "onDelete": "RESTRICT" }
    // { "type": "delete_relationship", "fromTable": "Cliente", "toTable": "Pedido" }
    // { "type": "add_note", "title": "Regla", "content": "..." }
    // { "type": "add_enum", "name": "estado_pedido", "values": ["pendiente", "pagado"] }
    // { "type": "set_dialect", "dialect": "postgresql" }
    // { "type": "set_diagram_name", "name": "Mi Proyecto" }
    // { "type": "auto_arrange" }
  ]
}`;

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
        reply: typeof parsed.reply === 'string' ? parsed.reply : cleaned,
        actions: Array.isArray(parsed.actions) ? parsed.actions : [],
      };
    } catch {
      // fallback a texto plano
    }
  }
  return { reply: cleaned || 'Listo.', actions: [] };
}

async function callNvidia(
  apiKey: string,
  model: string,
  messages: Array<{ role: string; content: string }>
) {
  const res = await fetch(NVIDIA_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2,
      max_tokens: 2048,
      chat_template_kwargs: { enable_thinking: false },
    }),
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

    const userMessages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
    const schemaSummary = JSON.stringify(body.schema || {});

    const llmMessages = [
      {
        role: 'system',
        content: `${SYSTEM_PROMPT}\n\nESQUEMA ACTUAL DEL USUARIO (JSON):\n${schemaSummary}`,
      },
      ...userMessages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '').slice(0, 4000),
      })),
    ];

    const primaryModel = (process.env.NVIDIA_MODEL || DEFAULT_MODEL).trim();
    let content = '';
    try {
      content = await callNvidia(apiKey, primaryModel, llmMessages);
    } catch {
      content = await callNvidia(apiKey, FALLBACK_MODEL, llmMessages);
    }

    const parsed = parseAiJson(content);
    res.status(200).json(parsed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error consultando la IA';
    res.status(500).json({ error: msg });
  }
}
