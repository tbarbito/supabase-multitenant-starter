// /auth/callback — confirmação de email + OAuth callback
//
// Resiliente a:
//   - clique duplo no link de email (token já consumido)
//   - reload da página de callback
//   - user já autenticado tentando confirmar de novo
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSiteUrl } from '@/lib/site-url';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/dashboard';

  // Usa SITE_URL canônico em vez de origin da request — protege contra
  // request chegar com Host localhost por algum motivo.
  const baseUrl = getSiteUrl();
  const supabase = await createClient();

  const {
    data: { user: existingUser },
  } = await supabase.auth.getUser();
  if (existingUser) {
    return NextResponse.redirect(`${baseUrl}${next}`);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${baseUrl}${next}`);
    }
    return NextResponse.redirect(`${baseUrl}/auth/login?info=already_confirmed`);
  }

  return NextResponse.redirect(`${baseUrl}/auth/login`);
}
