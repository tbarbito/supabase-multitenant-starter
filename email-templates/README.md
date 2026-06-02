# 📧 Email Templates do Manancial

Templates HTML pra usar no painel Supabase: **Authentication → Emails → Templates**.

Todos seguem a mesma vibe da landing: off-white + serif Georgia (fallback do Crimson Pro) + azul-água profundo + frase poética no rodapé. Compatível com Gmail, Apple Mail, Outlook web.

## Templates incluídos

| Arquivo | Quando o Supabase envia | Subject sugerido |
|---|---|---|
| `confirm-signup.html` | Após signup, pra confirmar email | `Confirme seu acesso ao Manancial` |
| `magic-link.html` | Pedido de login por link único | `Seu acesso ao Manancial` |
| `reset-password.html` | Pedido de recuperação de senha | `Redefinir sua senha no Manancial` |
| `email-change.html` | Mudança de email no perfil | `Confirmar novo email` |
| `invite.html` | Convite via Edge Function | `Você foi convidado para o Manancial` |

## Como aplicar no painel Supabase

1. Abre **https://supabase.com/dashboard/project/fjblikjjrniyqcjnlrvu/auth/templates**
2. Clica em cada template (na coluna lateral) e cola o HTML correspondente
3. Atualiza o **Subject heading** com o texto sugerido acima
4. **Save changes** em cada um

## Variáveis disponíveis

- `{{ .ConfirmationURL }}` — link de ação (clica e processa)
- `{{ .Token }}` — código de 6 dígitos (alternativa ao link)
- `{{ .SiteURL }}` — URL do site (`https://manancial.jonicarmo.tech`)
- `{{ .Email }}` — email do destinatário
- `{{ .NewEmail }}` — usado só no template de mudança de email

## Por que table-based?

Clientes de email (especialmente Outlook desktop) ignoram flexbox, grid, e muitas propriedades CSS modernas. Layout table-based + inline styles é o padrão histórico que funciona em qualquer um.

## Customizar mais

Se quiser variar:
- **Cor primária:** trocar `#1E5A8E` (azul-água) por outra
- **Fundo:** trocar `#FAFAF7` (off-white quente)
- **Texto poético:** mudar `a fonte flui, a origem repousa`
- **Logo:** adicionar um SVG inline ou imagem hospedada
