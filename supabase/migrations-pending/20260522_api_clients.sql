-- ============================================================================
-- 20260522 — api_clients (cadastro de clientes B2B do endpoint /api/v1/*)
-- ============================================================================
-- Cada API token pertence a 1 cliente. 1 cliente pode ter N tokens
-- (prod, staging, webhook…). Suspender o cliente revoga todos os tokens dele.

DO $$ BEGIN
    CREATE TYPE public.api_client_status AS ENUM ('active', 'suspended', 'churned');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.api_clients (
    id              uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
    company_id      uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name            text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
    contact_name    text,
    contact_email   text,
    cpf_cnpj        text,
    notes           text,
    status          public.api_client_status NOT NULL DEFAULT 'active',
    suspended_at    timestamptz,
    suspended_by    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    suspended_reason text,
    created_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS api_clients_company_idx
    ON public.api_clients (company_id, status);
CREATE INDEX IF NOT EXISTS api_clients_email_idx
    ON public.api_clients (contact_email)
    WHERE contact_email IS NOT NULL;

-- updated_at automático (reaproveita função do template)
DROP TRIGGER IF EXISTS api_clients_set_updated_at ON public.api_clients;
CREATE TRIGGER api_clients_set_updated_at
    BEFORE UPDATE ON public.api_clients
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

COMMENT ON TABLE public.api_clients IS
    'Cadastro de clientes B2B que consomem o endpoint /api/v1/*. 1:N com api_tokens.';

-- ============================================================================
-- Adiciona client_id em api_tokens
-- ============================================================================
ALTER TABLE public.api_tokens
    ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.api_clients(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS api_tokens_client_idx
    ON public.api_tokens (client_id);

COMMENT ON COLUMN public.api_tokens.client_id IS
    'Cliente B2B dono deste token. NULL apenas em tokens legados (migração).';

-- ============================================================================
-- Cria cliente "Interno" pra acomodar tokens legados / testes
-- ============================================================================
INSERT INTO public.api_clients (id, company_id, name, contact_name, notes, status)
VALUES (
    '00000000-0000-0000-0000-000000000c01'::uuid,
    '00000000-0000-0000-0000-000000000a01'::uuid,
    'Interno / Testes',
    'Equipe Manancial',
    'Cliente padrão pra tokens internos (smoke tests, demos, integrações ad-hoc).',
    'active'
)
ON CONFLICT (id) DO NOTHING;

-- Atribui tokens órfãos ao cliente Interno
UPDATE public.api_tokens
SET client_id = '00000000-0000-0000-0000-000000000c01'::uuid
WHERE client_id IS NULL
  AND company_id = '00000000-0000-0000-0000-000000000a01'::uuid;

-- ============================================================================
-- RLS
-- ============================================================================
ALTER TABLE public.api_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_clients FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS api_clients_select ON public.api_clients;
DROP POLICY IF EXISTS api_clients_insert ON public.api_clients;
DROP POLICY IF EXISTS api_clients_update ON public.api_clients;
DROP POLICY IF EXISTS api_clients_delete ON public.api_clients;

CREATE POLICY api_clients_select ON public.api_clients
    FOR SELECT TO authenticated
    USING (public.has_role_in(company_id, 'admin'));

CREATE POLICY api_clients_insert ON public.api_clients
    FOR INSERT TO authenticated
    WITH CHECK (
        public.has_role_in(company_id, 'admin')
        AND created_by = public.auth_uid()
    );

CREATE POLICY api_clients_update ON public.api_clients
    FOR UPDATE TO authenticated
    USING (public.has_role_in(company_id, 'admin'))
    WITH CHECK (public.has_role_in(company_id, 'admin'));

CREATE POLICY api_clients_delete ON public.api_clients
    FOR DELETE TO authenticated
    USING (public.has_role_in(company_id, 'owner'));
