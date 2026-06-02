'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Props = {
  companyId: string;
  initial?: {
    id: string;
    name: string;
    contact_name: string | null;
    contact_email: string | null;
    cpf_cnpj: string | null;
    notes: string | null;
  };
  onDone?: () => void;
};

export function ClientForm({ companyId, initial, onDone }: Props) {
  const router = useRouter();
  const isEdit = !!initial?.id;
  const [name, setName] = useState(initial?.name ?? '');
  const [contactName, setContactName] = useState(initial?.contact_name ?? '');
  const [contactEmail, setContactEmail] = useState(initial?.contact_email ?? '');
  const [cpfCnpj, setCpfCnpj] = useState(initial?.cpf_cnpj ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Nome precisa ter ao menos 2 caracteres.');
      return;
    }

    setLoading(true);
    const url = isEdit ? `/api/admin/clients/${initial!.id}` : '/api/admin/clients';
    const method = isEdit ? 'PATCH' : 'POST';
    const payload: Record<string, unknown> = {
      name: name.trim(),
      contact_name: contactName.trim(),
      contact_email: contactEmail.trim(),
      cpf_cnpj: cpfCnpj.trim(),
      notes: notes.trim(),
    };
    if (!isEdit) payload.company_id = companyId;

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    setLoading(false);

    if (!res.ok) {
      setError(body?.detail ?? body?.error ?? `Falha (${res.status})`);
      return;
    }

    if (isEdit) {
      router.refresh();
      onDone?.();
    } else {
      router.push(`/dashboard/admin/clients/${body.client.id}`);
      router.refresh();
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Nome do cliente / empresa <span className="text-danger">*</span>
        </label>
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex: Acme Ltda"
          className="w-full px-4 py-3 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
            Nome do contato
          </label>
          <input
            type="text"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="João Silva"
            className="w-full px-4 py-3 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
            Email do contato
          </label>
          <input
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            placeholder="joao@acme.com"
            className="w-full px-4 py-3 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          CPF / CNPJ (opcional)
        </label>
        <input
          type="text"
          value={cpfCnpj}
          onChange={(e) => setCpfCnpj(e.target.value)}
          placeholder="00.000.000/0001-00"
          className="w-full px-4 py-3 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-muted uppercase tracking-wider mb-2">
          Notas internas (opcional)
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
          placeholder="Observações sobre o contrato, plano, integração, etc."
          className="w-full px-4 py-3 bg-background border border-subtle rounded-md focus:outline-none focus:border-primary text-sm"
        />
      </div>

      <div className="flex items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-3 bg-primary text-background font-semibold rounded-md hover:bg-primary-hover disabled:opacity-50 text-sm"
        >
          {loading ? 'Salvando…' : isEdit ? 'Salvar alterações' : 'Cadastrar cliente'}
        </button>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </form>
  );
}
