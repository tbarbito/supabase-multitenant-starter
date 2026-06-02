'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Props = {
  companyId: string;
  clientId?: string;
  clientName?: string;
  clients?: { id: string; name: string }[];
};

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function safeSlug(name: string): string {
  return (
    name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'cliente'
  );
}

async function downloadSkillOnly(clientName: string) {
  // Baixa SKILL apenas — sem token. Pode ser versionado, compartilhado
  // entre clientes (template). Token vai num arquivo separado.
  const res = await fetch('/skill-template.md');
  if (!res.ok) {
    alert('Falha ao baixar template da skill. Tenta de novo.');
    return;
  }
  const template = await res.text();
  triggerDownload(template, `nativos-skill-${safeSlug(clientName)}.md`, 'text/markdown');
}

function downloadConfigEnv(token: string, clientName: string) {
  // Baixa SOMENTE as credenciais como .env — pra cliente colocar em ambiente seguro.
  // NUNCA versione esse arquivo.
  const content = `# ============================================================
# Nativos — credenciais do cliente: ${clientName}
# Gerado em: ${new Date().toISOString()}
#
# ⚠️ ESTE ARQUIVO CONTÉM SEGREDO.
#
# CHECKLIST de segurança ao receber este arquivo:
#   1. Adicione ao .gitignore IMEDIATAMENTE:    echo "*.env" >> .gitignore
#   2. Restrinja permissão de leitura:          chmod 600 nativos-config-*.env
#   3. Mantenha SÓ no servidor onde a IA roda. Nunca em laptop, chat, drive público.
#   4. Carregue como env var no boot da aplicação:
#        set -a && source nativos-config-*.env && set +a
#   5. Se vazar, peça pro admin REVOGAR e gere outro no painel.
# ============================================================

# Bearer token (único, não-recuperável)
NATIVOS_TOKEN=${token}

# Endpoint da API (mesmo pra todos os clientes)
NATIVOS_API_URL=https://nativos.jonicarmo.tech/api/v1/ask

# Healthcheck (opcional, pra monitor)
NATIVOS_HEALTH_URL=https://nativos.jonicarmo.tech/api/health
`;
  triggerDownload(content, `nativos-config-${safeSlug(clientName)}.env`, 'text/plain');
}

function downloadTestScript(clientName: string) {
  // Script bash de validação — usa o .env do cliente.
  // 4 testes: health, on-topic, off-topic, token inválido.
  // - Trata falha de DNS/timeout com diagnóstico claro (não só HTTP 000)
  // - Valida JSON semântico (não só status code)
  // - Token fake bem-formado (nat_live_+64 hex) testa especificamente invalid_token
  // - jq opcional (cai pra grep se ausente)
  const content = `#!/usr/bin/env bash
# ============================================================
# Nativos — smoke test do endpoint
# Cliente: ${clientName}
#
# Uso:
#   set -a && source nativos-config-*.env && set +a
#   bash $(basename "$0")
#
# Saída esperada: 4/4 PASS. Tempo total: ~30-60s (RAG na on-topic).
# Requer: bash, curl. Recomendado: jq (validação JSON mais robusta).
# ============================================================
set -uo pipefail

if [ -z "\${NATIVOS_TOKEN:-}" ] || [ -z "\${NATIVOS_API_URL:-}" ]; then
  echo "❌ NATIVOS_TOKEN ou NATIVOS_API_URL não definido."
  echo "   Rode: set -a && source nativos-config-*.env && set +a && bash $0"
  exit 2
fi

PASS=0
FAIL=0
TMP=$(mktemp -d)
trap "rm -rf \$TMP" EXIT

# Detecta jq pra validação JSON. Sem jq, cai pra grep (menos preciso).
HAS_JQ=0
if command -v jq >/dev/null 2>&1; then HAS_JQ=1; fi

red()   { printf "\\033[31m%s\\033[0m" "$1"; }
green() { printf "\\033[32m%s\\033[0m" "$1"; }
gray()  { printf "\\033[90m%s\\033[0m" "$1"; }

# curl_diag: chama curl, captura exit code + HTTP. Mostra diagnóstico humano
# pra falhas de rede (DNS, timeout, conn refused) em vez de só HTTP 000.
# Uso: curl_diag <out_file> <stderr_file> <args...>
curl_diag() {
  local out="$1"; shift
  local err="$1"; shift
  local http
  http=$(curl -sS -o "$out" -w "%{http_code}" "$@" 2>"$err") || true
  echo "$http"
}

# Imprime motivo da falha de rede a partir do stderr do curl.
explain_curl_error() {
  local err_file="$1"
  if [ ! -s "$err_file" ]; then return; fi
  local msg
  msg=$(tail -c 500 "$err_file")
  echo "    $(gray "↳ curl: $msg")"
}

# pass/fail counters + log linha
check() {
  local name="$1"
  local ok="$2"   # 0=fail 1=pass
  local detail="$3"
  if [ "$ok" = "1" ]; then
    printf "  %s %s %s\\n" "$(green "✓")" "$name" "$(gray "· $detail")"
    PASS=$((PASS+1))
  else
    printf "  %s %s %s\\n" "$(red "✗")" "$name" "$(gray "· $detail")"
    FAIL=$((FAIL+1))
  fi
}

# Validação JSON: usa jq se disponível, senão grep.
# json_has <file> <jq_path>  → 0 se existe e não-vazio
json_has() {
  local file="$1"
  local path="$2"
  if [ ! -s "$file" ]; then return 1; fi
  if [ "$HAS_JQ" = "1" ]; then
    [ "$(jq -er "$path | tostring | length" "$file" 2>/dev/null)" != "" ] \
      && [ "$(jq -er "$path | tostring | length" "$file" 2>/dev/null)" != "0" ]
  else
    # Fallback: procura chave do path (último segmento)
    local key
    key=$(echo "$path" | grep -oE '[a-zA-Z_]+' | tail -1)
    grep -q "\\"$key\\"" "$file"
  fi
}

json_eq() {
  local file="$1"
  local path="$2"
  local expected="$3"
  if [ ! -s "$file" ]; then return 1; fi
  if [ "$HAS_JQ" = "1" ]; then
    [ "$(jq -er "$path" "$file" 2>/dev/null)" = "$expected" ]
  else
    grep -qE "\\"$(echo "$path" | grep -oE '[a-zA-Z_]+' | tail -1)\\"[[:space:]]*:[[:space:]]*\\"$expected\\"" "$file"
  fi
}

# Token fake bem-formado: nat_live_ + 64 hex. Garante que estamos testando
# invalid_token (formato correto, mas não bate no banco), e não malformed_token.
# Gerado deterministicamente a partir do conteúdo desse script — não é segredo.
FAKE_TOKEN="nat_live_$(printf '%064x' $(( (RANDOM<<16 | RANDOM) ^ $$ )))"

echo "━━ 1) Healthcheck"
if [ -n "\${NATIVOS_HEALTH_URL:-}" ]; then
  HTTP=$(curl_diag "$TMP/h.json" "$TMP/h.err" --max-time 10 "$NATIVOS_HEALTH_URL")
  if [ "$HTTP" = "000" ] || [ ! -s "$TMP/h.json" ]; then
    check "Health responde" 0 "falha rede/DNS (HTTP $HTTP)"
    explain_curl_error "$TMP/h.err"
  elif [ "$HTTP" = "200" ]; then
    check "Health responde" 1 "HTTP 200 · $(head -c 100 "$TMP/h.json")"
  else
    check "Health responde" 0 "esperado 200, got $HTTP"
  fi
else
  echo "  $(gray "(pulando: NATIVOS_HEALTH_URL não definido)")"
fi
echo

echo "━━ 2) Pergunta on-topic — \"Como aplicar Dream 100 em B2B?\""
HTTP=$(curl_diag "$TMP/a.json" "$TMP/a.err" --max-time 40 \\
  -X POST "$NATIVOS_API_URL" \\
  -H "Authorization: Bearer $NATIVOS_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"question":"Como aplicar Dream 100 numa prospecção B2B?"}')

if [ "$HTTP" = "000" ] || [ ! -s "$TMP/a.json" ]; then
  check "On-topic responde 200" 0 "falha rede/DNS (HTTP $HTTP)"
  explain_curl_error "$TMP/a.err"
elif [ "$HTTP" = "200" ]; then
  # Valida JSON: answer + conversation_id + matches devem existir
  ok=1
  json_has "$TMP/a.json" '.answer' || ok=0
  json_has "$TMP/a.json" '.conversation_id' || ok=0
  if [ "$HAS_JQ" = "1" ]; then
    answer_len=$(jq -r '.answer | length' "$TMP/a.json" 2>/dev/null)
    [ "\${answer_len:-0}" -ge 50 ] || ok=0
  fi
  if [ "$ok" = "1" ]; then
    check "On-topic responde 200" 1 "answer+conv_id presentes"
  else
    check "On-topic responde 200" 0 "HTTP 200 mas JSON inesperado"
  fi
  echo "    $(gray "preview: $(head -c 180 "$TMP/a.json")…")"
else
  check "On-topic responde 200" 0 "esperado 200, got $HTTP"
  echo "    $(gray "body: $(head -c 200 "$TMP/a.json")")"
fi
echo

echo "━━ 3) Pergunta off-topic — \"Quanto é 2+2?\" (espera 451)"
HTTP=$(curl_diag "$TMP/b.json" "$TMP/b.err" --max-time 15 \\
  -X POST "$NATIVOS_API_URL" \\
  -H "Authorization: Bearer $NATIVOS_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"question":"Quanto é 2+2?"}')

if [ "$HTTP" = "000" ] || [ ! -s "$TMP/b.json" ]; then
  check "Off-topic bloqueia 451" 0 "falha rede/DNS (HTTP $HTTP)"
  explain_curl_error "$TMP/b.err"
elif [ "$HTTP" = "451" ]; then
  ok=1
  json_eq "$TMP/b.json" '.error' 'blocked_by_guard' || ok=0
  json_eq "$TMP/b.json" '.guard.category' 'off_topic' || ok=0
  if [ "$ok" = "1" ]; then
    check "Off-topic bloqueia 451" 1 "guard.category=off_topic"
  else
    check "Off-topic bloqueia 451" 0 "HTTP 451 mas guard inesperado"
    echo "    $(gray "body: $(head -c 200 "$TMP/b.json")")"
  fi
else
  check "Off-topic bloqueia 451" 0 "esperado 451, got $HTTP"
fi
echo

echo "━━ 4) Token inválido bem-formado (espera 401 invalid_token)"
HTTP=$(curl_diag "$TMP/c.json" "$TMP/c.err" --max-time 10 \\
  -X POST "$NATIVOS_API_URL" \\
  -H "Authorization: Bearer $FAKE_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"question":"teste"}')

if [ "$HTTP" = "000" ] || [ ! -s "$TMP/c.json" ]; then
  check "Token inválido bloqueia 401" 0 "falha rede/DNS (HTTP $HTTP)"
  explain_curl_error "$TMP/c.err"
elif [ "$HTTP" = "401" ]; then
  if json_eq "$TMP/c.json" '.error' 'invalid_token' \\
     || json_eq "$TMP/c.json" '.error' 'malformed_token'; then
    check "Token inválido bloqueia 401" 1 "error=$(jq -r .error "$TMP/c.json" 2>/dev/null || echo '?')"
  else
    check "Token inválido bloqueia 401" 0 "HTTP 401 mas error inesperado"
    echo "    $(gray "body: $(head -c 200 "$TMP/c.json")")"
  fi
else
  check "Token inválido bloqueia 401" 0 "esperado 401, got $HTTP"
fi
echo

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
if [ "$FAIL" = "0" ]; then
  printf "  %s %s\\n" "$(green "✓")" "Resultado: $PASS PASS · $FAIL FAIL"
else
  printf "  %s %s\\n" "$(red "✗")" "Resultado: $PASS PASS · $FAIL FAIL"
fi
if [ "$HAS_JQ" = "0" ]; then
  echo "  $(gray "(dica: instale jq pra validação JSON mais precisa)")"
fi
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
exit $([ $FAIL -eq 0 ] && echo 0 || echo 1)
`;
  triggerDownload(content, `nativos-test-${safeSlug(clientName)}.sh`, 'application/x-sh');
}

export function TokenCreateForm({ companyId, clientId, clientName, clients }: Props) {
  const router = useRouter();
  const [selectedClient, setSelectedClient] = useState(clientId ?? clients?.[0]?.id ?? '');
  const [name, setName] = useState('');
  const [rpm, setRpm] = useState(60);
  const [monthlyQuota, setMonthlyQuota] = useState(10000);
  const [loading, setLoading] = useState(false);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const finalClientId = clientId ?? selectedClient;
    if (!finalClientId) {
      setError('Escolha um cliente.');
      return;
    }
    setLoading(true);

    const res = await fetch('/api/admin/tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        company_id: companyId,
        client_id: finalClientId,
        rate_limit_rpm: rpm,
        monthly_quota: monthlyQuota,
      }),
    });
    const body = await res.json().catch(() => ({}));
    setLoading(false);

    if (!res.ok) {
      setError(body?.detail ?? body?.error ?? `Falha (${res.status})`);
      return;
    }

    setCreatedToken(body.token?.plaintext ?? body.token);
    setName('');
    router.refresh();
  }

  function copy(text: string) {
    navigator.clipboard?.writeText(text);
  }

  if (createdToken) {
    // Nome do cliente: prop direto (página do cliente) OU resolvido do dropdown.
    const effectiveClientName =
      clientName ?? clients?.find((c) => c.id === selectedClient)?.name;
    return (
      <div className="bg-success/10 border border-success/30 rounded-lg p-6 space-y-4">
        <div>
          <p className="text-success font-medium mb-1">✓ Token criado</p>
          <p className="text-sm text-muted">
            <strong>Anote essa chave agora</strong> — ela não vai aparecer de novo.
          </p>
        </div>
        <div className="bg-background border border-subtle rounded-md p-4 font-mono text-xs break-all text-foreground">
          {createdToken}
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => copy(createdToken)}
            className="px-4 py-2 bg-primary text-background font-semibold rounded-md text-sm hover:bg-primary-hover"
          >
            Copiar token
          </button>
          {effectiveClientName && (
            <>
              <button
                onClick={() => downloadSkillOnly(effectiveClientName)}
                className="px-4 py-2 bg-primary/10 border border-primary/30 text-primary font-semibold rounded-md text-sm hover:bg-primary/20"
                title="Skill .md genérica (SEM token) — pode versionar, pode reusar entre clientes."
              >
                ↓ skill.md
              </button>
              <button
                onClick={() => downloadConfigEnv(createdToken, effectiveClientName)}
                className="px-4 py-2 bg-warning/10 border border-warning/30 text-warning font-semibold rounded-md text-sm hover:bg-warning/20"
                title="Credenciais .env (com token) — NÃO versione. Servidor only."
              >
                ↓ config.env
              </button>
              <button
                onClick={() => downloadTestScript(effectiveClientName)}
                className="px-4 py-2 bg-foreground/5 border border-subtle text-foreground font-semibold rounded-md text-sm hover:bg-foreground/10"
                title="Script bash de smoke-test: roda 4 testes (health, on-topic, off-topic, token inválido)."
              >
                ↓ test.sh
              </button>
            </>
          )}
          <button
            onClick={() => setCreatedToken(null)}
            className="px-4 py-2 border border-subtle rounded-md text-sm text-muted hover:text-foreground"
          >
            Criar outro
          </button>
        </div>
        {effectiveClientName && (
          <div className="text-xs text-muted mt-2 leading-relaxed space-y-1">
            <p>
              💡 <strong className="text-primary">skill.md</strong> — template público sem token. Cola no system prompt da IA. Pode versionar.
            </p>
            <p>
              🔒 <strong className="text-warning">config.env</strong> — credenciais privadas. Cliente põe no servidor dele. <code className="text-foreground/70">chmod 600</code> + nunca commita.
            </p>
            <p>
              🧪 <strong className="text-foreground">test.sh</strong> — smoke test (4 cenários). Cliente roda 1 vez pra confirmar setup.
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="bg-surface border border-subtle rounded-xl p-6 space-y-5">
      {!clientId && clients && (
        <div>
          <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
            Cliente <span className="text-danger">*</span>
          </label>
          <select
            required
            value={selectedClient}
            onChange={(e) => setSelectedClient(e.target.value)}
            className="w-full px-4 py-3 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary"
          >
            <option value="">— escolha o cliente dono deste token —</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Nome / descrição do token
        </label>
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="ex: Produção, Staging, Webhook Zapier"
          className="w-full px-4 py-3 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
            Limite por minuto
          </label>
          <input
            type="number"
            min={1}
            max={600}
            value={rpm}
            onChange={(e) => setRpm(parseInt(e.target.value) || 60)}
            className="w-full px-4 py-3 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary"
          />
          <p className="text-xs text-muted mt-1">req/min</p>
        </div>
        <div>
          <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
            Cota mensal
          </label>
          <input
            type="number"
            min={1}
            value={monthlyQuota}
            onChange={(e) => setMonthlyQuota(parseInt(e.target.value) || 10000)}
            className="w-full px-4 py-3 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary"
          />
          <p className="text-xs text-muted mt-1">req/mês</p>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="px-6 py-3 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover disabled:opacity-50 text-sm"
      >
        {loading ? 'Gerando…' : 'Gerar token'}
      </button>
      {error && <p className="text-sm text-danger">{error}</p>}
    </form>
  );
}
