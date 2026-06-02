// =============================================================================
// Middleware Next.js — refresh do JWT + proteção de rotas
// =============================================================================
// Sem este middleware, o JWT expira e o usuário "cai" do login sem aviso.
// O Supabase SSR usa cookies, então o refresh PRECISA acontecer no middleware
// (que tem acesso a request/response cookies).
// =============================================================================

import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

type CookieToSet = { name: string; value: string; options: CookieOptions };

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  // -------------------------------------------------------------------------
  // Roteamento por hostname
  //
  //   nativos.jonicarmo.tech    → host PRINCIPAL: admin + endpoint público B2B
  //   manancial.jonicarmo.tech  → redirect 308 pra nativos.* (legado)
  //
  // Pra /api/v1/* (endpoint público com Bearer token), o handler já cuida
  // de auth e CORS — middleware não precisa rodar Supabase auth.
  // -------------------------------------------------------------------------
  const host = request.headers.get('host')?.toLowerCase() ?? '';
  const pathnameEarly = request.nextUrl.pathname;

  const isManancialHost = host.startsWith('manancial.');
  if (isManancialHost) {
    // Preserva path + query mas troca o host. Constrói a URL final manualmente
    // pra não herdar o port interno do Next (`:3000`) ao clonar o nextUrl.
    const target = `https://${host.replace(/^manancial\./, 'nativos.')}${request.nextUrl.pathname}${request.nextUrl.search}`;
    return NextResponse.redirect(target, 308);
  }

  // Pra /api/v1/* o handler é autossuficiente (Bearer token).
  if (pathnameEarly.startsWith('/api/v1/')) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANTE: chamar getUser() — ele revalida o JWT contra o servidor Supabase.
  // getSession() lê só do cookie e pode aceitar JWT forjado em SSR.
  const { data: { user } } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  // -------------------------------------------------------------------------
  // Whitelist de emails — só os emails em ADMIN_EMAILS (env, separados por vírgula)
  // podem acessar o admin. Quem logar e não estiver na lista é deslogado e cai
  // em /auth/login?info=not_allowed.
  // -------------------------------------------------------------------------
  if (user) {
    const whitelist = (process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const userEmail = (user.email ?? '').toLowerCase();
    const isAllowed = whitelist.length === 0 || whitelist.includes(userEmail);
    if (!isAllowed && !pathname.startsWith('/auth/logout')) {
      const url = request.nextUrl.clone();
      url.pathname = '/auth/login';
      url.searchParams.set('info', 'not_allowed');
      // Sinaliza pra próxima request: signOut via cookie-flush no /auth/logout endpoint
      const res = NextResponse.redirect(url);
      // Limpa cookies do Supabase
      for (const cookie of request.cookies.getAll()) {
        if (cookie.name.startsWith('sb-')) {
          res.cookies.delete(cookie.name);
        }
      }
      return res;
    }
  }

  // Rotas de auth — incluem páginas de login/signup E endpoints (callback, logout)
  const isAuthRoute = pathname.startsWith('/auth');
  // Páginas visuais de auth (rejeitar se já logado)
  const isAuthPage = pathname === '/auth/login' || pathname === '/auth/signup';
  // Rotas públicas (página inicial + convite por token + legal + health + API pública v1)
  const isPublicRoute =
    pathname === '/' ||
    pathname.startsWith('/invite') ||
    pathname === '/terms' ||
    pathname === '/privacy' ||
    pathname === '/api/health' ||
    pathname.startsWith('/api/v1/');

  if (!user && !isAuthRoute && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = '/auth/login';
    url.searchParams.set('redirect', pathname);
    return NextResponse.redirect(url);
  }

  // Só rejeita páginas visuais; logout/callback continuam passando.
  if (user && isAuthPage) {
    const url = request.nextUrl.clone();
    url.pathname = '/dashboard';
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
