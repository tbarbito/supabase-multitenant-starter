// =============================================================================
// scripts/create-admin.ts — cria conta admin no Supabase.
// =============================================================================
// Cria user com senha temporária + membership admin + sync app_metadata.
// Se o user já existir, só garante membership/app_metadata corretos.
//
// Uso:
//   pnpm tsx --env-file=.env.local scripts/create-admin.ts <email>
//
// IMPORTANTE: também adicione o email em ADMIN_EMAILS no .env.local
// e reinicie o dev pra middleware aceitar.
// =============================================================================

import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'crypto';

const COMPANY_ID = '00000000-0000-0000-0000-000000000a01';

function generatePassword(length = 16): string {
  // Senha forte: maiúsculas/minúsculas/dígitos/símbolos, sem chars ambíguos.
  const sets = [
    'ABCDEFGHJKLMNPQRSTUVWXYZ',
    'abcdefghijkmnpqrstuvwxyz',
    '23456789',
    '!@#$%&*+=?-_',
  ];
  const all = sets.join('');
  const bytes = randomBytes(length * 2);
  const pick = (n: number) => sets[n][bytes[n] % sets[n].length];
  // Garante 1 de cada classe
  let pwd = sets.map((_, i) => pick(i)).join('');
  // Preenche resto random
  for (let i = sets.length; i < length; i++) {
    pwd += all[bytes[i] % all.length];
  }
  // Embaralha
  const arr = pwd.split('');
  for (let i = arr.length - 1; i > 0; i--) {
    const j = bytes[i + length] % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join('');
}

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    console.error('Uso: pnpm tsx --env-file=.env.local scripts/create-admin.ts <email>');
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!url || !serviceKey) {
    console.error('Faltam NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local');
    process.exit(1);
  }

  const supa = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log(`\n━━ Criando/garantindo admin: ${email}`);

  let userId: string | null = null;
  let password: string | null = null;
  let wasNew = false;

  // 1. Tenta criar
  const tempPwd = generatePassword();
  const { data: created, error: createErr } = await supa.auth.admin.createUser({
    email,
    password: tempPwd,
    email_confirm: true,
  });

  if (created?.user) {
    userId = created.user.id;
    password = tempPwd;
    wasNew = true;
    console.log(`✓ User criado · id=${userId}`);
  } else if (createErr && /already|exists|registered/i.test(createErr.message)) {
    console.log(`ℹ User já existe — localizando…`);
    // 1a. Lista todos os users e acha o email
    const { data: list } = await supa.auth.admin.listUsers({ perPage: 1000 });
    const found = list?.users.find((u) => u.email?.toLowerCase() === email);
    if (!found) {
      console.error('Erro: user existe mas não consegui localizar via listUsers');
      process.exit(1);
    }
    userId = found.id;
    console.log(`✓ User localizado · id=${userId}`);
  } else if (createErr) {
    console.error('Erro ao criar user:', createErr.message);
    process.exit(1);
  }

  if (!userId) {
    console.error('Sem userId; abortando');
    process.exit(1);
  }

  // 2. Upsert membership como admin
  console.log('━━ Garantindo membership admin…');
  const { error: mErr } = await supa.from('memberships').upsert(
    {
      user_id: userId,
      company_id: COMPANY_ID,
      role: 'admin',
    },
    { onConflict: 'user_id,company_id' },
  );
  if (mErr) {
    console.error('Falha em memberships:', mErr.message);
    process.exit(1);
  }
  console.log('✓ Membership ok');

  // 3. Sincroniza app_metadata
  console.log('━━ Sincronizando app_metadata…');
  const { error: metaErr } = await supa.auth.admin.updateUserById(userId, {
    app_metadata: {
      memberships: [{ company_id: COMPANY_ID, role: 'admin' }],
      active_company_id: COMPANY_ID,
    },
  });
  if (metaErr) {
    console.error('Falha em updateUserById:', metaErr.message);
    process.exit(1);
  }
  console.log('✓ app_metadata sincronizado');

  console.log('\n' + '━'.repeat(70));
  console.log(`Email:           ${email}`);
  console.log(`Role:            admin · company ${COMPANY_ID}`);
  if (wasNew) {
    console.log(`Senha inicial:   ${password}`);
    console.log(`Login:           https://nativos.jonicarmo.tech/auth/login`);
    console.log('');
    console.log('Recomende ao user trocar a senha em /auth/recover assim que logar.');
  } else {
    console.log(`Status:          user já existia · só ajustei role/metadata`);
    console.log(`Login:           https://nativos.jonicarmo.tech/auth/login`);
    console.log('');
    console.log('Se ele esqueceu a senha, peça pra usar /auth/recover.');
  }
  console.log('━'.repeat(70));
  console.log('\nLEMBRETE: adicione o email em ADMIN_EMAILS no .env.local + reinicie o dev.');
}

main().catch((e) => {
  console.error('Falha fatal:', e);
  process.exit(1);
});
