import type { Settings } from '../types';
import { tr } from './i18n';

export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  text: string;
  images?: string[];
}

export type AiErrorCode = 'missingConfig' | 'http' | 'network' | 'timeout' | 'empty' | 'free';

export class AiError extends Error {
  code: AiErrorCode;
  detail?: string;

  constructor(code: AiErrorCode, detail?: string) {
    super(detail ?? code);
    this.name = 'AiError';
    this.code = code;
    this.detail = detail;
  }
}

export function aiErrorText(error: unknown): string {
  if (error instanceof AiError) {
    if (error.code === 'missingConfig') return error.detail ?? tr('ai.errorConfig');
    if (error.code === 'http') return tr('ai.errorHttp', { detail: error.detail ?? '' });
    if (error.code === 'network') return tr('ai.errorNetwork', { detail: error.detail ?? '' });
    if (error.code === 'timeout') return tr('ai.errorTimeout');
    if (error.code === 'empty') return tr('ai.errorEmpty');
    if (error.code === 'free') return tr('ai.errorFree');
  }
  const detail = error instanceof Error ? error.message : String(error);
  return tr('ai.errorUnknown', { error: detail });
}

export function aiConfigProblem(settings: Settings): string | null {
  if (settings.aiProvider === 'own') {
    if (!settings.aiOwnBaseUrl.trim() || !settings.aiOwnModel.trim()) return tr('ai.errorOwnConfig');
    return null;
  }
  if (settings.aiProvider === 'gemini') {
    if (!settings.aiGeminiApiKey.trim() || !settings.aiGeminiModel.trim()) return tr('ai.errorGeminiConfig');
    return null;
  }
  return null;
}

export function aiProviderReady(settings: Settings): boolean {
  return aiConfigProblem(settings) === null;
}

interface BuiltRequest {
  url: string;
  init: RequestInit;
  extract?: (data: unknown) => string;
  timeoutMs?: number;
}

function toOpenAiMessage(message: AiMessage): Record<string, unknown> {
  if (message.images && message.images.length > 0) {
    return {
      role: message.role,
      content: [
        { type: 'text', text: message.text },
        ...message.images.map((url) => ({ type: 'image_url', image_url: { url } })),
      ],
    };
  }
  return { role: message.role, content: message.text };
}

function extractOpenAi(data: unknown): string {
  const root = data as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = root?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        const text = (part as { text?: unknown })?.text;
        return typeof text === 'string' ? text : '';
      })
      .join('');
  }
  return '';
}

function extractGemini(data: unknown): string {
  const root = data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return (root?.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? '').join('');
}

function splitDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/s);
  if (!match) return { mimeType: 'image/jpeg', data: dataUrl };
  return { mimeType: match[1], data: match[2] };
}

function buildOwnRequest(settings: Settings, messages: AiMessage[]): BuiltRequest {
  const base = settings.aiOwnBaseUrl.trim().replace(/\/+$/, '');
  const url = /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = settings.aiOwnApiKey.trim();
  if (key) headers.Authorization = `Bearer ${key}`;
  return {
    url,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: settings.aiOwnModel.trim(),
        messages: messages.map(toOpenAiMessage),
        temperature: 0.2,
      }),
    },
    extract: extractOpenAi,
  };
}

function buildGeminiRequest(settings: Settings, messages: AiMessage[]): BuiltRequest {
  const model = settings.aiGeminiModel.trim().replace(/^models\//i, '');
  const key = settings.aiGeminiApiKey.trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const systemText = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.text)
    .join('\n\n');
  const contents = messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [
        { text: message.text },
        ...(message.images ?? []).map((image) => {
          const { mimeType, data } = splitDataUrl(image);
          return { inlineData: { mimeType, data } };
        }),
      ],
    }));
  const body: Record<string, unknown> = {
    contents,
    generationConfig: { temperature: 0.2 },
  };
  if (systemText) body.systemInstruction = { parts: [{ text: systemText }] };
  return {
    url,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    extract: extractGemini,
  };
}

const FREE_HORDE_URL = 'https://oai.aihorde.net/v1/chat/completions';
const FREE_HORDE_KEY = '0000000000';
const FREE_HORDE_TEXT_MODELS = [
  'koboldcpp/Apertus-v1.5-8B',
  'koboldcpp/G4-MeroMero-26B-A4B-it-uncensored-heretic.i1-IQ4_XS',
  'koboldcpp/gemma-4-E4B-it',
];
const FREE_HORDE_VISION_MODELS = [
  'koboldcpp/debug-Gemma-4-E2B-it-ARA-Abliterated.i1',
  'koboldcpp/RPBizkit-Gemma4-v2-26B-A4B',
];
const FREE_LLM7_URL = 'https://api.llm7.io/v1/chat/completions';
const FREE_LLM7_KEY = 'unused';
const FREE_PROMPT_LIMIT = 1400;
const FREE_BUDGET_MS = 120000;

function freePrompt(messages: AiMessage[]): string {
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.text)
    .join('\n\n');
  const conversation = messages
    .filter((message) => message.role !== 'system')
    .map((message) => (message.role === 'assistant' ? `Assistant: ${message.text}` : message.text))
    .join('\n\n');
  const maxSystem = Math.floor(FREE_PROMPT_LIMIT * 0.6);
  const systemPart = system.length > maxSystem ? system.slice(0, maxSystem) : system;
  const room = FREE_PROMPT_LIMIT - systemPart.length;
  let contentPart = conversation;
  if (contentPart.length > room) {
    const head = Math.floor(room * 0.5);
    const tail = room - head;
    contentPart = `${contentPart.slice(0, head)}\n[...]\n${contentPart.slice(-tail)}`;
  }
  return systemPart ? `${systemPart}\n\n${contentPart}` : contentPart;
}

function buildFreeRequests(messages: AiMessage[]): BuiltRequest[] {
  const vision = messages.some((message) => message.images?.length);
  const payloadMessages = messages.map(toOpenAiMessage);
  const requests: BuiltRequest[] = [];
  if (!vision) {
    requests.push({
      url: FREE_LLM7_URL,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${FREE_LLM7_KEY}` },
        body: JSON.stringify({
          model: 'mistral-Nemo-Instruct-2407',
          messages: payloadMessages,
          temperature: 0.2,
          max_tokens: 900,
        }),
      },
      extract: extractOpenAi,
      timeoutMs: 25000,
    });
  }
  for (const model of vision ? FREE_HORDE_VISION_MODELS : FREE_HORDE_TEXT_MODELS) {
    requests.push({
      url: FREE_HORDE_URL,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${FREE_HORDE_KEY}` },
        body: JSON.stringify({
          model,
          messages: payloadMessages,
          temperature: 0.2,
          max_tokens: vision ? 900 : 800,
        }),
      },
      extract: extractOpenAi,
      timeoutMs: 45000,
    });
  }
  if (vision) {
    requests.push({
      url: FREE_LLM7_URL,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${FREE_LLM7_KEY}` },
        body: JSON.stringify({
          model: 'gemma4:31b',
          messages: payloadMessages,
          temperature: 0.2,
          max_tokens: 900,
        }),
      },
      extract: extractOpenAi,
      timeoutMs: 30000,
    });
    return requests;
  }
  const prompt = freePrompt(messages);
  const target = `https://text.pollinations.ai/${encodeURIComponent(prompt)}?model=openai`;
  requests.push(
    {
      url: `https://proxy.cors.dev/?url=${encodeURIComponent(target)}`,
      init: { method: 'GET', headers: { Accept: 'text/plain' } },
      timeoutMs: 30000,
    },
    {
      url: `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`,
      init: { method: 'GET', headers: { Accept: 'text/plain' } },
      timeoutMs: 12000,
    },
  );
  return requests;
}

export interface AiCallOptions {
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

async function executeRequest(request: BuiltRequest, fetcher: typeof fetch, options: AiCallOptions): Promise<string> {
  const timeoutMs = request.timeoutMs
    ? Math.min(options.timeoutMs ?? request.timeoutMs, request.timeoutMs)
    : (options.timeoutMs ?? 60000);
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onAbort);
  if (options.signal?.aborted) controller.abort();
  try {
    let response: Response;
    try {
      response = await fetcher(request.url, { ...request.init, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new AiError('timeout');
      if (options.signal?.aborted) throw new AiError('network', 'aborted');
      throw new AiError('network', error instanceof Error ? error.message : String(error));
    }
    if (!response.ok) {
      let detail = '';
      try {
        detail = (await response.text()).slice(0, 240);
      } catch {
        detail = '';
      }
      throw new AiError('http', `${response.status}${detail ? ` · ${detail}` : ''}`);
    }
    let text: string;
    if (request.extract) {
      let data: unknown;
      try {
        data = await response.json();
      } catch {
        throw new AiError('empty');
      }
      text = request.extract(data);
    } else {
      try {
        text = await response.text();
      } catch {
        throw new AiError('empty');
      }
    }
    if (!text || !text.trim()) throw new AiError('empty');
    return text.trim();
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

export async function callAi(settings: Settings, messages: AiMessage[], options: AiCallOptions = {}): Promise<string> {
  const problem = aiConfigProblem(settings);
  if (problem) throw new AiError('missingConfig', problem);
  const fetcher = options.fetcher ?? fetch;
  if (settings.aiProvider === 'own') return executeRequest(buildOwnRequest(settings, messages), fetcher, options);
  if (settings.aiProvider === 'gemini') return executeRequest(buildGeminiRequest(settings, messages), fetcher, options);
  const requests = buildFreeRequests(messages);
  const budget = options.timeoutMs ?? FREE_BUDGET_MS;
  const startedAt = Date.now();
  let lastError: unknown = null;
  for (const request of requests) {
    const remaining = budget - (Date.now() - startedAt);
    if (remaining < 1500) break;
    try {
      return await executeRequest(request, fetcher, { ...options, timeoutMs: remaining });
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError instanceof AiError) throw new AiError('free', lastError.detail ?? lastError.code);
  throw new AiError('free');
}

export function parseJsonFromText(text: string): unknown | null {
  const stripped = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const candidates = [stripped];
  const firstObject = stripped.indexOf('{');
  const lastObject = stripped.lastIndexOf('}');
  if (firstObject >= 0 && lastObject > firstObject) candidates.push(stripped.slice(firstObject, lastObject + 1));
  const firstArray = stripped.indexOf('[');
  const lastArray = stripped.lastIndexOf(']');
  if (firstArray >= 0 && lastArray > firstArray) candidates.push(stripped.slice(firstArray, lastArray + 1));
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      continue;
    }
  }
  return null;
}

export async function testAiConnection(settings: Settings, options: AiCallOptions = {}): Promise<{ ok: boolean; error?: string }> {
  try {
    await callAi(settings, [{ role: 'user', text: 'Responda apenas: OK' }], { ...options, timeoutMs: options.timeoutMs ?? 30000 });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: aiErrorText(error) };
  }
}
