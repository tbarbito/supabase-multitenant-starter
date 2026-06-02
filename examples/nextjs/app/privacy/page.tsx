import Link from 'next/link';

export const metadata = { title: 'Privacidade · Nativos' };

export default function PrivacyPage() {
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
        <h1 className="font-serif text-4xl mb-2">Política de Privacidade</h1>
        <p className="text-sm text-muted mb-12">Última atualização: 2026-05-19</p>

        <h2 className="font-serif text-2xl mt-10 mb-4">1. O que coletamos</h2>
        <ul>
          <li><strong>Cadastro:</strong> nome, email, senha (hash).</li>
          <li><strong>Uso:</strong> perguntas que você faz ao tutor e respostas geradas.</li>
          <li><strong>Métricas:</strong> tokens consumidos, latência, custos por chamada.</li>
          <li><strong>Auditoria:</strong> tentativas bloqueadas pelos guards (input/output) com texto
          original — usadas pra melhorar os filtros.</li>
          <li><strong>Atividade:</strong> log imutável de ações sensíveis (login, mudanças de papel,
          convites, suspensões).</li>
        </ul>

        <h2 className="font-serif text-2xl mt-10 mb-4">2. O que NÃO armazenamos</h2>
        <ul>
          <li>PDFs, livros ou materiais brutos enviados pelo administrador para ingestão são
            processados em memória e descartados imediatamente. Só o texto sanitizado (sem
            referências) é salvo.</li>
          <li>Conteúdo de mensagens fora do contexto do tutor.</li>
          <li>Dados sensíveis como CPF, telefone, endereço — não pedimos.</li>
        </ul>

        <h2 className="font-serif text-2xl mt-10 mb-4">3. Quem acessa seus dados</h2>
        <ul>
          <li><strong>Você:</strong> suas próprias perguntas e respostas.</li>
          <li><strong>Administradores e professores do seu grupo:</strong> nomes, papéis,
          auditoria e métricas agregadas.</li>
          <li><strong>Outros membros:</strong> apenas seu nome (não veem suas conversas).</li>
          <li><strong>Provedores técnicos:</strong> Supabase (banco), Anthropic (Claude),
          OpenAI (embeddings), Cloudflare (DNS/CDN). Cada um tem sua própria política.</li>
        </ul>

        <h2 className="font-serif text-2xl mt-10 mb-4">4. Onde os dados ficam</h2>
        <p>
          Banco hospedado no Supabase (região decidida pelo grupo). Chamadas a LLMs passam por
          Anthropic (Claude) e OpenAI (embeddings) — dados de cada pergunta saem da nossa
          infraestrutura nesse momento. Anthropic e OpenAI não treinam seus modelos com
          chamadas via API por padrão.
        </p>

        <h2 className="font-serif text-2xl mt-10 mb-4">5. Por quanto tempo guardamos</h2>
        <ul>
          <li>Conta ativa: enquanto você for membro de algum grupo.</li>
          <li>Conversas: indefinidamente, salvo solicitação de exclusão.</li>
          <li>Auditoria de incidentes (guards): pelo menos 1 ano pra evolução dos filtros.</li>
          <li>Audit log institucional: imutável (não deletável por design).</li>
        </ul>

        <h2 className="font-serif text-2xl mt-10 mb-4">6. Seus direitos</h2>
        <p>
          Você pode solicitar ao administrador do seu grupo: visualização dos seus dados,
          correção, exclusão da conta, exportação. A LGPD se aplica.
        </p>

        <h2 className="font-serif text-2xl mt-10 mb-4">7. Segurança</h2>
        <ul>
          <li>Senhas: hash bcrypt + política mínima de 12 caracteres.</li>
          <li>Conexões: HTTPS obrigatório.</li>
          <li>Isolamento: Row-Level Security em todas as tabelas; cada grupo só vê os próprios
          dados.</li>
          <li>Backups: diários, encriptados.</li>
        </ul>

        <h2 className="font-serif text-2xl mt-10 mb-4">8. Contato</h2>
        <p>
          Para qualquer dúvida sobre privacidade, fale com o administrador do seu grupo de
          estudo.
        </p>

        <p className="text-sm text-muted mt-16 pt-8 border-t border-subtle">
          Veja também: <Link href="/terms" className="text-primary hover:underline">Termos de Uso</Link>
        </p>
      </article>
    </main>
  );
}
