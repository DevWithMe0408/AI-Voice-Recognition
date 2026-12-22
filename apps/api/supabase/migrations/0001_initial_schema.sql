-- ==============================================================================
-- LectureSync AI — Initial Supabase PostgreSQL Schema (Multi-tenant + RLS)
-- Reference: docs/03-detailed-implementation-plan.md (Section 2)
-- ==============================================================================

-- 1. Required extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Courses (FR-COURSE-01, FR-COURSE-02, FR-EDIT-04)
CREATE TABLE IF NOT EXISTS public.courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    term_name TEXT NOT NULL,
    name TEXT NOT NULL,
    default_language_mode TEXT NOT NULL DEFAULT 'vi_en'
        CHECK (default_language_mode IN ('vi', 'en', 'fr', 'zh', 'ja', 'ko', 'vi_en', 'vi_fr', 'auto')),
    custom_glossary_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_courses_user_term ON public.courses (user_id, term_name);

-- 3. Lecture Sessions (FR-AUDIO, FR-PLAT-02)
CREATE TABLE IF NOT EXISTS public.lecture_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    language_mode TEXT NOT NULL DEFAULT 'vi_en'
        CHECK (language_mode IN ('vi', 'en', 'fr', 'zh', 'ja', 'ko', 'vi_en', 'vi_fr', 'auto')),
    status TEXT NOT NULL DEFAULT 'recording'
        CHECK (status IN ('recording', 'pass1_done', 'uploading', 'pass2_processing', 'ready', 'failed')),
    audio_r2_key TEXT,
    duration_ms BIGINT NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    local_audio_path TEXT,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_course ON public.lecture_sessions (user_id, course_id, recorded_at DESC);

-- 4. Transcript Segments (ADR-03: language-agnostic TimedToken JSONB, NFC normalized)
CREATE TABLE IF NOT EXISTS public.transcript_segments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.lecture_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    seq_index INTEGER NOT NULL CHECK (seq_index >= 0),
    start_ms BIGINT NOT NULL CHECK (start_ms >= 0),
    end_ms BIGINT NOT NULL CHECK (end_ms >= start_ms),
    source TEXT NOT NULL CHECK (source IN ('pass1', 'pass2', 'merged')),
    tokens_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (session_id, source, seq_index)
);

CREATE INDEX IF NOT EXISTS idx_segments_session_seq ON public.transcript_segments (session_id, source, seq_index);

-- 5. Session Bookmarks (FR-EDIT-03)
CREATE TABLE IF NOT EXISTS public.session_bookmarks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.lecture_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    timestamp_ms BIGINT NOT NULL CHECK (timestamp_ms >= 0),
    tag TEXT NOT NULL CHECK (tag IN ('unclear', 'important', 'exam')),
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_session_ts ON public.session_bookmarks (session_id, timestamp_ms);

-- 6. Course Documents (Slides per session & Textbooks per course)
CREATE TABLE IF NOT EXISTS public.course_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    session_id UUID REFERENCES public.lecture_sessions(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL CHECK (doc_type IN ('slide', 'textbook', 'note')),
    filename TEXT NOT NULL,
    r2_key TEXT NOT NULL,
    page_count INTEGER CHECK (page_count IS NULL OR page_count >= 0),
    extracted_terms_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    indexed_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (indexed_status IN ('pending', 'processing', 'indexed', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_user_course ON public.course_documents (user_id, course_id, doc_type);
CREATE INDEX IF NOT EXISTS idx_documents_session ON public.course_documents (session_id) WHERE session_id IS NOT NULL;

-- 7. Document Chunks (Tier 2 Hybrid RAG: pgvector cosine + tsvector BM25)
CREATE TABLE IF NOT EXISTS public.document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES public.course_documents(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    chapter_title TEXT,
    page_start INTEGER NOT NULL CHECK (page_start >= 1),
    page_end INTEGER NOT NULL CHECK (page_end >= page_start),
    content TEXT NOT NULL,
    embedding vector(768),
    fts_vector tsvector GENERATED ALWAYS AS (
        to_tsvector('simple', coalesce(chapter_title, '') || ' ' || content)
    ) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chunks_document ON public.document_chunks (document_id, page_start);
CREATE INDEX IF NOT EXISTS idx_chunks_fts ON public.document_chunks USING GIN (fts_vector);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
    ON public.document_chunks USING hnsw (embedding vector_cosine_ops);

-- 8. Study Guides (FR-SYNTH-01, FR-SYNTH-02, FR-SYNTH-03)
CREATE TABLE IF NOT EXISTS public.study_guides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.lecture_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    model_used TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'default' CHECK (mode IN ('default', 'deep_study')),
    content_markdown TEXT NOT NULL,
    citations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    glossary_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_guides_session ON public.study_guides (session_id, created_at DESC);

-- 9. Background Jobs (Pass 2 ASR, Textbook Indexing, Synthesis status tracking)
CREATE TABLE IF NOT EXISTS public.background_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    session_id UUID REFERENCES public.lecture_sessions(id) ON DELETE CASCADE,
    document_id UUID REFERENCES public.course_documents(id) ON DELETE CASCADE,
    job_type TEXT NOT NULL CHECK (job_type IN ('pass2_asr', 'document_process', 'synthesis')),
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'transcribing', 'merging', 'synthesizing', 'completed', 'failed')),
    progress SMALLINT NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
    result_json JSONB,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jobs_user_status ON public.background_jobs (user_id, status, created_at DESC);

-- ==============================================================================
-- Row-Level Security (RLS): Strict per-user tenant isolation (auth.uid() = user_id)
-- ==============================================================================

ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecture_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transcript_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_guides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.background_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY courses_tenant_isolation ON public.courses
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY lecture_sessions_tenant_isolation ON public.lecture_sessions
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY transcript_segments_tenant_isolation ON public.transcript_segments
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY session_bookmarks_tenant_isolation ON public.session_bookmarks
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY course_documents_tenant_isolation ON public.course_documents
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY document_chunks_tenant_isolation ON public.document_chunks
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY study_guides_tenant_isolation ON public.study_guides
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY background_jobs_tenant_isolation ON public.background_jobs
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
