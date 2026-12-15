import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Lang, Usage } from "../../../shared/types.js";
import { config } from "../config.js";
import type { AgentClient } from "./agent.js";

type StreamParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

const Rewrites = z.object({
  rewrites: z.array(z.object({ index: z.number().int().min(0), text: z.string().min(1).max(4000) })),
});

/** Esquema para la salida estructurada (subconjunto de JSON Schema que acepta la API). */
const REWRITES_SCHEMA = {
  type: "object",
  properties: {
    rewrites: {
      type: "array",
      items: {
        type: "object",
        properties: { index: { type: "integer" }, text: { type: "string" } },
        required: ["index", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["rewrites"],
  additionalProperties: false,
} as const;

const SYSTEM = {
  es: `Eres especialista en lectura fácil (Easy Read / lenguaje claro). Reescribes textos de sitios web para que los entiendan personas con discapacidad intelectual, dislexia, baja escolaridad o que leen en un idioma que no es el suyo.

Reglas:
- Frases cortas: de 8 a 15 palabras. Una idea por frase.
- Palabras comunes. Si un término técnico es necesario, explícalo con palabras sencillas.
- Voz activa y trato directo («usted puede…», «tú puedes…»), con el mismo trato que use el original.
- Conserva todo dato importante: cifras, plazos, precios, condiciones, nombres.
- No inventes información ni agregues opiniones.
- Escribe en el mismo idioma del texto original.
- Devuelve un texto plano por párrafo (sin viñetas ni formato).`,
  en: `You are a specialist in Easy Read / plain language. You rewrite website text so it can be understood by people with intellectual disabilities, dyslexia, little schooling, or who are reading in a language that isn't their own.

Rules:
- Short sentences: 8 to 15 words. One idea per sentence.
- Common words. If a technical term is needed, explain it in simple words.
- Active voice, addressing the reader directly ("you can…").
- Keep every important fact: numbers, deadlines, prices, conditions, names.
- Don't invent information or add opinions.
- Write in the same language as the original text.
- Return plain text per paragraph (no bullets or formatting).`,
};

export interface PlainResult {
  texts: (string | null)[];
  usage: Usage;
}

/** Reescribe en lectura fácil una lista de párrafos (una sola llamada, con salida estructurada). */
export async function rewritePlain(
  paragraphs: string[],
  lang: Lang,
  options: { client?: AgentClient; model?: string; signal?: AbortSignal } = {},
): Promise<PlainResult> {
  const client: AgentClient = options.client ?? new Anthropic({ maxRetries: 2 });
  const model = options.model ?? config.ai.model;
  const fallback = !model.startsWith("claude-haiku");
  const list = paragraphs.map((p, i) => `[${i}] ${p}`).join("\n\n");
  const instruction =
    lang === "es"
      ? `Reescribe en lectura fácil cada uno de estos ${paragraphs.length} párrafos de un sitio web. Responde con un elemento por párrafo, con el mismo índice.\n\n${list}`
      : `Rewrite each of these ${paragraphs.length} website paragraphs in plain language. Reply with one item per paragraph, using the same index.\n\n${list}`;

  const params = {
    model,
    max_tokens: 8000,
    system: SYSTEM[lang],
    thinking: { type: "adaptive" as const },
    output_config: { effort: "low" as const, format: { type: "json_schema" as const, schema: REWRITES_SCHEMA } },
    messages: [{ role: "user" as const, content: instruction }],
    ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  };

  const message = await client.beta.messages.stream(params as unknown as StreamParams, { signal: options.signal }).finalMessage();
  if (message.stop_reason === "refusal") throw new Error(lang === "es" ? "el modelo rechazó la solicitud" : "the model declined the request");
  if (message.stop_reason === "max_tokens") throw new Error(lang === "es" ? "respuesta incompleta" : "incomplete response");
  const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const parsed = Rewrites.parse(JSON.parse(text));

  const texts: (string | null)[] = paragraphs.map(() => null);
  for (const r of parsed.rewrites) {
    if (r.index < texts.length && !texts[r.index]) texts[r.index] = r.text.replace(/\s+/g, " ").trim();
  }
  const u = message.usage;
  return {
    texts,
    usage: {
      inputTokens: u.input_tokens,
      outputTokens: u.output_tokens,
      cacheReadTokens: u.cache_read_input_tokens ?? 0,
      cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
      turns: 1,
    },
  };
}
