// 관리용: knowledge에서 embedding이 비어 있는 조각을 채워요.
// body에 {"query": "..."}를 주면 그 질문과 가까운 조각 순위를 돌려줘요(검색 품질 확인용).
// 호출할 때 Authorization: Bearer <anon 키>가 필요해요(verify_jwt).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { embed, embedPending } from '../_shared/gemini.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

Deno.serve(async (req) => {
  try {
    const body = await req.json().catch(() => ({}))
    const embedded = await embedPending(db)
    if (typeof body.query === 'string' && body.query.trim()) {
      const { data, error } = await db.rpc('match_knowledge', {
        query_embedding: JSON.stringify(await embed(body.query.slice(0, 500), 'RETRIEVAL_QUERY')),
        match_count: 7,
      })
      if (error) throw error
      return Response.json(data.map((r: any) => ({ title: r.title, similarity: Number(r.similarity.toFixed(3)) })))
    }
    return Response.json({ embedded })
  } catch (e) {
    console.error(e)
    return Response.json({ error: String(e) }, { status: 500 })
  }
})
