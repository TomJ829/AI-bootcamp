// Gemini 호출을 모아 둔 파일이에요. embed, chat 두 함수가 같이 써요.
// 키는 Supabase Edge Function 비밀값 GEMINI_API_KEY에서 읽어요.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

const KEY = Deno.env.get('GEMINI_API_KEY')!
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/'

export const EMBED_MODEL = 'gemini-embedding-2'
// 답변 모델 순서. 앞 모델이 실패하거나 12초 안에 답하지 않으면 다음 모델로 넘어가요.
// 2026-12-21 측정: 3.1-flash-lite(생각 최소)가 약 1초로 가장 빨랐고, flash-latest는 붐벼서 25초 넘게 걸렸어요.
export const CHAT_MODELS: [string, Record<string, unknown>][] = [
  ['gemini-3.1-flash-lite', { thinkingLevel: 'minimal' }],
  ['gemini-flash-lite-latest', { thinkingLevel: 'minimal' }],
  ['gemini-flash-latest', { thinkingLevel: 'low' }],
]
const CHAT_TIMEOUT_MS = 12_000
export const DIMS = 768 // knowledge.embedding 크기와 같아야 해요

async function call(path: string, body: unknown, timeoutMs = 15_000) {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'x-goog-api-key': KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!r.ok) throw Object.assign(new Error(`Gemini ${path} ${r.status}: ${(await r.text()).slice(0, 300)}`), { status: r.status })
  return r.json()
}

// 글은 RETRIEVAL_DOCUMENT, 질문은 RETRIEVAL_QUERY로 임베딩해요.
export async function embed(text: string, taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY'): Promise<number[]> {
  const j = await call(`${EMBED_MODEL}:embedContent`, {
    content: { parts: [{ text }] },
    taskType,
    outputDimensionality: DIMS,
  })
  const v: number[] = j.embedding.values
  const n = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1
  return v.map((x) => x / n)
}

// embedding이 비어 있는 조각(새로 생기거나 내용이 바뀐 것)을 채워요.
export async function embedPending(db: SupabaseClient): Promise<number> {
  const { data: rows, error } = await db.from('knowledge').select('id, title, content').is('embedding', null)
  if (error) throw error
  for (const r of rows ?? []) {
    const vec = await embed(`${r.title}\n${r.content}`, 'RETRIEVAL_DOCUMENT')
    const { error: e } = await db.from('knowledge').update({
      embedding: JSON.stringify(vec),
      embedded_at: new Date().toISOString(),
      embedding_model: EMBED_MODEL,
    }).eq('id', r.id)
    if (e) throw e
  }
  return rows?.length ?? 0
}

export type Turn = { role: 'user' | 'model'; text: string }

export async function generate(system: string, turns: Turn[]): Promise<{ text: string; model: string }> {
  let last: unknown
  for (const [model, thinkingConfig] of CHAT_MODELS) {
    try {
      const j = await call(`${model}:generateContent`, {
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
        generationConfig: { temperature: 0.4, maxOutputTokens: 1024, thinkingConfig },
      }, CHAT_TIMEOUT_MS)
      const parts = j.candidates?.[0]?.content?.parts ?? []
      const text = parts.filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join('').trim()
      if (text) return { text, model }
      last = new Error(`${model} 빈 답변 (${j.candidates?.[0]?.finishReason ?? '이유 모름'})`)
    } catch (e) {
      last = e
    }
    console.warn(`${model} 실패, 다음 모델로 넘어가요:`, String(last).slice(0, 200))
  }
  throw last
}
