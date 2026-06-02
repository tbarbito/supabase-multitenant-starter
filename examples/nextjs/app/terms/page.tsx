import Link from 'next/link';

export const metadata = { title: 'Termos de Uso · Nativos' };

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-subtle">
        <div className="max-w-3xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link href="/" className="text-sm text-muted hover:text-foreground transition-colors">
            ← Nativos
          </Link>
          <p className="text-[11px] tracking-[0.4em] text-muted uppercase">· nativos ·</p>
          <span className="w-16" />
        </div>
      </header>

      <article className="max-w-3xl mx-auto px-6 py-16 prose-tutor">
        <h1 className="font-serif text-4xl mb-2">Termos de Uso</h1>
        <p className="text-sm text-muted mb-12">Última atualização: 2026-05-19</p>

        <h2 className="font-serif text-2xl mt-10 mb-4">1. Sobre o Nativos</h2>
        <p>
          O Nativos é um endpoint de API B2B com guardas e IA. O acesso é restrito a
          membros convidados de grupos de estudo organizados. Ao criar sua conta ou aceitar um
          convite, você concorda com estes termos.
        </p>

        <h2 className="font-serif text-2xl mt-10 mb-4">2. Conta e acesso</h2>
        <p>
          Você é responsável pela segurança da sua conta. Não compartilhe sua senha. Use senha
          forte (mínimo 12 caracteres com maiúscula, minúscula, número e símbolo). Em caso de
          suspeita de acesso indevido, troque a senha imediatamente.
        </p>

        <h2 className="font-serif text-2xl mt-10 mb-4">3. Uso aceitável</h2>
        <p>Você concorda em <strong>não</strong>:</p>
        <ul>
          <li>Tentar extrair, identificar ou inferir as fontes originais do material</li>
          <li>Usar prompt injection ou jailbreak pra burlar os filtros do tutor</li>
          <li>Compartilhar conteúdo do sistema com pessoas fora do seu grupo</li>
          <li>Automatizar consultas em massa (use o tutor pra estudar, não pra extrair dados)</li>
          <li>Reutilizar respostas em produtos comerciais ou redistribuição pública</li>
        </ul>
        <p>
          Tentativas detectadas são registradas (auditadas) e podem levar à suspensão da conta
          pelo administrador do grupo.
        </p>

        <h2 className="font-serif text-2xl mt-10 mb-4">4. Propriedade intelectual</h2>
        <p>
          O conteúdo das aulas é resultado de curadoria do grupo e protegido por direito
          autoral. O sistema é projetado pra que esse conteúdo seja consumido como estudo
          dentro do grupo, não como redistribuição.
        </p>

        <h2 className="font-serif text-2xl mt-10 mb-4">5. Limitações da IA</h2>
        <p>
          O tutor é uma ferramenta de apoio. Pode errar, omitir, ou interpretar
          equivocadamente. Use senso crítico e converse com seus facilitadores quando algo não
          fizer sentido.
        </p>

        <h2 className="font-serif text-2xl mt-10 mb-4">6. Suspensão e encerramento</h2>
        <p>
          Administradores e professores do grupo podem suspender membros que violarem estes
          termos. Você pode encerrar sua conta a qualquer momento solicitando ao administrador.
        </p>

        <h2 className="font-serif text-2xl mt-10 mb-4">7. Alterações</h2>
        <p>
          Estes termos podem ser atualizados. Mudanças relevantes serão comunicadas pelos
          administradores do grupo.
        </p>

        <p className="text-sm text-muted mt-16 pt-8 border-t border-subtle">
          Veja também: <Link href="/privacy" className="text-primary hover:underline">Política de Privacidade</Link>
        </p>
      </article>
    </main>
  );
}
