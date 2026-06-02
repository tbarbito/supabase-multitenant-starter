// TEMP — cunha um token de teste pra exercitar /api/v1/ask.
// Descobre company/client/user válidos e insere em api_tokens (projeto principal).
// Imprime o nat_live_ em texto plano UMA vez. Deletar depois do teste.
//
//   pnpm tsx --env-file=.env.local scripts/mint-test-token.ts [--commit]
//
// Sem --commit: só faz discovery e mostra o que usaria (dry-run).

import { createServiceClient } from '@/lib/supabase/service';
import { generateApiToken } from '@/lib/api-tokens';

const COMMIT = process.argv.includes('--commit');

async function main() {
  const svc = createServiceClient();

  const { data: companies, error: cErr } = await svc
    .from('companies')
    .select('id, name')
    .limit(20);
  if (cErr) throw new Error(`companies: ${cErr.message}`);

  const nativos =
    companies?.find((c) => /nativos/i.test(c.name ?? '')) ?? companies?.[0];
  if (!nativos) throw new Error('Nenhuma company encontrada.');

  const { data: clients } = await svc
    .from('api_clients')
    .select('id, name, company_id')
    .eq('company_id', nativos.id)
    .limit(5);
  let client = clients?.[0] ?? null;

  // created_by: reaproveita o de um token existente, senão pega 1º user.
  const { data: existingTok } = await svc
    .from('api_tokens')
    .select('created_by')
    .not('created_by', 'is', null)
    .limit(1)
    .maybeSingle();

  let createdBy: string | null = existingTok?.created_by ?? null;
  if (!createdBy) {
    const { data: users } = await svc.auth.admin.listUsers();
    createdBy = users?.users?.[0]?.id ?? null;
  }

  console.log('--- discovery ---');
  console.log('company:', nativos.id, nativos.name);
  console.log('client :', client?.id ?? '(nenhum)', client?.name ?? '');
  console.log('created_by:', createdBy ?? '(nenhum)');
  console.log('clients na company:', clients?.length ?? 0);

  if (!COMMIT) {
    console.log('\n[dry-run] rode com --commit pra inserir o token.');
    return;
  }

  if (!createdBy) throw new Error('Sem created_by — nenhum user encontrado.');

  // Cria um api_clients de teste se a company não tiver nenhum.
  if (!client) {
    const { data: newClient, error: clErr } = await svc
      .from('api_clients')
      .insert({
        company_id: nativos.id,
        name: 'TEST client (smoke) — deletar',
        created_by: createdBy,
      })
      .select('id, name')
      .single();
    if (clErr || !newClient) throw new Error(`criar api_clients: ${clErr?.message}`);
    client = newClient;
    console.log('api_clients criado:', client.id);
  }

  const { token, tokenHash, tokenPrefix } = generateApiToken();
  const { data, error } = await svc
    .from('api_tokens')
    .insert({
      name: 'TEST — gerado p/ smoke test (deletar)',
      token_hash: tokenHash,
      token_prefix: tokenPrefix,
      company_id: nativos.id,
      client_id: client.id,
      created_by: createdBy,
      scope: 'corpus:read',
      rate_limit_rpm: 60,
      monthly_quota: 10000,
    })
    .select('id, token_prefix, created_at')
    .single();

  if (error || !data) throw new Error(`insert: ${error?.message}`);

  console.log('\n--- TOKEN CRIADO (guarde, some depois) ---');
  console.log('id    :', data.id);
  console.log('prefix:', data.token_prefix);
  console.log('TOKEN :', token);
}

main().catch((e) => {
  console.error('FALHA:', e.message ?? e);
  process.exit(1);
});
