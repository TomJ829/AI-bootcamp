-- 자기소개 페이지(index.html) 데이터베이스 (Supabase 프로젝트 ibxglsajybsbtjngfahs)
-- 누구나 읽을 수 있고, 쓰기는 대시보드(관리자)에서만 해요. 방명록만 방문자도 쓸 수 있어요.
-- 빈 데이터베이스에서 이 파일을 위에서부터 실행하면 지금 상태와 같아져요.

-- 기본 정보: 한 줄만 둬요
create table public.profile (
  id smallint primary key default 1 check (id = 1),
  name text not null,
  nickname text,
  gender text,
  headline text not null,             -- 첫 화면 한 줄 소개
  about text[] not null default '{}', -- 소개 문단들
  location text,
  job text,
  career text,                        -- 경력 또는 학년
  updated_at timestamptz not null default now()
);

-- 좋아하는 것들
create table public.likes (
  id bigint generated always as identity primary key,
  icon text not null,                 -- game, watch, run, cam, book 등
  title text not null,
  description text not null,
  sort_order int not null default 0
);

-- 걸어온 길
create table public.timeline (
  id bigint generated always as identity primary key,
  period text not null,               -- 예: 2024 – 지금
  title text not null,
  description text,
  sort_order int not null default 0
);

-- 할 줄 아는 것
create table public.skills (
  id bigint generated always as identity primary key,
  name text not null,
  level int not null check (level between 0 and 100),
  sort_order int not null default 0
);

-- 연락처
create table public.contacts (
  id bigint generated always as identity primary key,
  label text not null,                -- 이메일, 깃허브
  value text not null,                -- 화면에 보이는 글자
  url text,                           -- 링크(없으면 글자만)
  sort_order int not null default 0
);

-- 방명록: 방문자가 이름과 글을 남겨요
create table public.guestbook (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 20),
  message text not null check (char_length(message) between 1 and 300),
  created_at timestamptz not null default now()
);

-- ───── 권한 ─────
alter table public.profile   enable row level security;
alter table public.likes     enable row level security;
alter table public.timeline  enable row level security;
alter table public.skills    enable row level security;
alter table public.contacts  enable row level security;
alter table public.guestbook enable row level security;

create policy "공개 읽기" on public.profile   for select to anon, authenticated using (true);
create policy "공개 읽기" on public.likes     for select to anon, authenticated using (true);
create policy "공개 읽기" on public.timeline  for select to anon, authenticated using (true);
create policy "공개 읽기" on public.skills    for select to anon, authenticated using (true);
create policy "공개 읽기" on public.contacts  for select to anon, authenticated using (true);
create policy "공개 읽기" on public.guestbook for select to anon, authenticated using (true);
create policy "누구나 글 남기기" on public.guestbook for insert to anon, authenticated with check (true);

-- 이 프로젝트는 새 테이블에 권한을 자동으로 주지 않아서 직접 열어 줘요
grant usage on schema public to anon, authenticated;
grant select on public.profile, public.likes, public.timeline, public.skills, public.contacts, public.guestbook to anon, authenticated;
-- 방문자는 이름과 글만 넣을 수 있어요(작성 시각은 서버가 정해요)
revoke insert on public.guestbook from anon, authenticated;
grant insert (name, message) on public.guestbook to anon, authenticated;

-- ───── 챗봇용 임베딩 ─────
-- knowledge: 위 테이블들을 문장 조각으로 바꿔 둔 곳. 원본이 바뀌면 트리거가 자동으로 다시 만들어요.
-- 내용이 바뀐 조각은 embedding이 비워지고, chat 함수가 다음 질문 때 자동으로 다시 임베딩해요.
-- 벡터 크기 768은 Gemini gemini-embedding-2 기준이에요(functions/_shared/gemini.ts의 DIMS와 같아야 해요).
-- 처음엔 무료 내장 모델 gte-small(384)을 썼지만 영어 전용이라 한국어 검색이 잘 안 돼서 바꿨어요.
-- 방명록은 방문자가 쓴 글이라 챗봇 지식에 넣지 않아요.
create extension if not exists vector with schema extensions;

create table public.knowledge (
  id bigint generated always as identity primary key,
  source text not null,               -- profile, profile_about, likes, timeline, skills, contacts
  source_id bigint not null,          -- 원본 줄의 id (skills, contacts는 하나로 묶어서 0)
  title text not null,
  content text not null,              -- 임베딩할 문장
  embedding extensions.vector(768),
  embedded_at timestamptz,
  embedding_model text,               -- 어떤 모델로 임베딩했는지
  updated_at timestamptz not null default now(),
  unique (source, source_id)
);
create index knowledge_embedding_idx on public.knowledge using hnsw (embedding extensions.vector_cosine_ops);

-- 원본 테이블을 문장으로 바꾼 모습. 조각마다 이름이 들어가서 혼자 읽어도 뜻이 통해요.
create view public.knowledge_source with (security_invoker = true) as
with me as (
  select coalesce(name || coalesce('(' || nickname || ')', ''), '이 사람') as who from public.profile where id = 1
)
select 'profile'::text as source, p.id::bigint as source_id, '기본 정보'::text as title,
  concat_ws(' ',
    format('이름은 %s입니다.', p.name),
    case when p.nickname is not null then format('닉네임은 %s입니다.', p.nickname) end,
    case when p.gender is not null then format('성별은 %s입니다.', p.gender) end,
    case when p.location is not null then format('사는 곳은 %s입니다.', p.location) end,
    case when p.job is not null then format('하는 일: %s.', p.job) end,
    case when p.career is not null then format('학년/경력: %s.', p.career) end,
    format('한 줄 소개: %s', p.headline)) as content
from public.profile p
union all
select 'profile_about', p.id, '자기소개', (select who from me) || '의 자기소개: ' || array_to_string(p.about, ' ')
from public.profile p where cardinality(p.about) > 0
union all
select 'likes', l.id, '좋아하는 것: ' || l.title,
  format('%s이(가) 좋아하는 것: %s. %s', (select who from me), l.title, l.description)
from public.likes l
union all
select 'timeline', t.id, '걸어온 길: ' || t.title,
  format('%s의 이력 (%s): %s. %s', (select who from me), t.period, t.title, coalesce(t.description, ''))
from public.timeline t
union all
select 'skills', 0, '할 줄 아는 것',
  (select who from me) || '이(가) 다룰 줄 아는 기술과 스스로 매긴 수준(100점 만점): '
  || string_agg(s.name || ' ' || s.level || '점', ', ' order by s.sort_order)
from public.skills s having count(*) > 0
union all
select 'contacts', 0, '연락처',
  (select who from me) || '의 연락처: ' || string_agg(c.label || ' ' || c.value, ', ' order by c.sort_order)
from public.contacts c having count(*) > 0;

create function public.refresh_knowledge() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.knowledge as k (source, source_id, title, content)
  select source, source_id, title, content from public.knowledge_source
  on conflict (source, source_id) do update set
    title = excluded.title,
    content = excluded.content,
    embedding       = case when k.content = excluded.content and k.title = excluded.title then k.embedding end,
    embedded_at     = case when k.content = excluded.content and k.title = excluded.title then k.embedded_at end,
    embedding_model = case when k.content = excluded.content and k.title = excluded.title then k.embedding_model end,
    updated_at      = case when k.content = excluded.content and k.title = excluded.title then k.updated_at else now() end;

  delete from public.knowledge k
  where not exists (select 1 from public.knowledge_source s
                    where s.source = k.source and s.source_id = k.source_id);
end $$;

create function public.knowledge_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.refresh_knowledge();
  return null;
end $$;

create trigger knowledge_sync after insert or update or delete or truncate on public.profile  for each statement execute function public.knowledge_sync();
create trigger knowledge_sync after insert or update or delete or truncate on public.likes    for each statement execute function public.knowledge_sync();
create trigger knowledge_sync after insert or update or delete or truncate on public.timeline for each statement execute function public.knowledge_sync();
create trigger knowledge_sync after insert or update or delete or truncate on public.skills   for each statement execute function public.knowledge_sync();
create trigger knowledge_sync after insert or update or delete or truncate on public.contacts for each statement execute function public.knowledge_sync();

-- 질문 임베딩과 가장 가까운 조각을 찾아요. 예: select * from match_knowledge('[...]', 5);
create function public.match_knowledge(
  query_embedding extensions.vector(768),
  match_count int default 5,
  min_similarity float default 0
) returns table (id bigint, source text, title text, content text, similarity float)
language sql stable set search_path = '' as $$
  select k.id, k.source, k.title, k.content,
         1 - (k.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.knowledge k
  where k.embedding is not null
    and 1 - (k.embedding operator(extensions.<=>) query_embedding) >= min_similarity
  order by k.embedding operator(extensions.<=>) query_embedding
  limit match_count;
$$;

alter table public.knowledge enable row level security;
create policy "공개 읽기" on public.knowledge for select to anon, authenticated using (true);

revoke all on public.knowledge_source from anon, authenticated;
grant select on public.knowledge to anon, authenticated;
grant select, update (embedding, embedded_at, embedding_model) on public.knowledge to service_role;
grant select on public.profile, public.likes, public.timeline, public.skills, public.contacts, public.guestbook, public.knowledge_source to service_role;

revoke execute on function public.refresh_knowledge() from public, anon, authenticated;
revoke execute on function public.knowledge_sync() from public, anon, authenticated;
revoke execute on function public.match_knowledge(extensions.vector, int, float) from public;
grant execute on function public.match_knowledge(extensions.vector, int, float) to anon, authenticated, service_role;

-- ───── 내용 ─────
insert into public.profile (name, nickname, gender, headline, about, location, job, career) values (
  '정양헌', '톰앤젤리', '남자',
  '컴퓨터공학과에서 프로그램 개발을 공부하는 학생입니다.',
  array[
    '대구에 살고 있고, 2024년에 대구가톨릭대학교 컴퓨터공학과에 입학해 지금 3학년입니다. 프로그램 개발을 공부하고 있습니다.',
    '처음 보는 사람에게는 경계심을 가지는 편이지만, 조금 더 친해지면 스스럼없이 가까워집니다.'
  ],
  '대구', '컴퓨터공학과 학생', '3학년'
);

insert into public.likes (icon, title, description, sort_order) values
  ('game',  '게임',        '리그오브레전드 칼바람 증강을 좋아합니다.', 1),
  ('watch', '유튜브 보기', '유튜브를 자주 보면서 시간을 보냅니다.', 2);

insert into public.timeline (period, title, description, sort_order) values
  ('2024 – 지금', '대구가톨릭대학교 컴퓨터공학과', '2024년에 입학해 프로그램 개발을 공부하고 있으며, 지금 3학년입니다.', 1);

-- 수준은 임시로 정한 값이에요
insert into public.skills (name, level, sort_order) values
  ('Java', 60, 1), ('C', 50, 2), ('Python', 45, 3), ('HTML · CSS', 50, 4), ('SQL', 40, 5);

insert into public.contacts (label, value, url, sort_order) values
  ('이메일', 'jsm082911@gmail.com', null, 1),
  ('깃허브', 'github.com/TomJ829', 'https://github.com/TomJ829', 2);
