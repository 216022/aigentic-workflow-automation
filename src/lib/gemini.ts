import { GoogleGenAI } from '@google/genai';

let sharedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedClient;
}

export const DEFAULT_GEMINI_MODEL = 'gemini-helium';
export const ALLOWED_GEMINI_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);

export function resolveSafeModel(model?: string): string {
  if (model && ALLOWED_GEMINI_MODELS.has(model)) {
    return model;
  }
  return DEFAULT_GEMINI_MODEL;
}

export interface TextGenerationOptions {
  prompt: string;
  systemInstruction?: string;
  model?: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
}

export async function generateText(opts: TextGenerationOptions): Promise<{ text: string; model: string }> {
  const ai = getGeminiClient();
  const model = resolveSafeModel(opts.model);
  const interaction = await ai.interactions.create({
    model,
    input: opts.prompt,
    ...(opts.systemInstruction ? { system_instruction: opts.systemInstruction } : {}),
    ...(opts.thinkingLevel ? { generation_config: { thinking_level: opts.thinkingLevel } } : {}),
    store: false,
  });

  return {
    text: interaction.output_text?.trim() ?? '',
    model,
  };
}

export async function generateStructuredJson<T = unknown>(
  prompt: string,
  schema: Record<string, unknown>,
  systemInstruction?: string,
  model?: string,
): Promise<{ data: T; rawText: string; model: string }> {
  const ai = getGeminiClient();
  const safeModel = resolveSafeModel(model);
  const interaction = await ai.interactions.create({
    model: safeModel,
    input: prompt,
    ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim() || '{}';
  const data = JSON.parse(rawText) as T;
  return { data, rawText, model: safeModel };
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const ai = getGeminiClient();
  const result = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: [text],
  });
  const values = result.embeddings?.[0]?.values;
  if (!values || !Array.isArray(values)) {
    throw new Error('Embedding service returned an empty vector.');
  }
  return values;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
