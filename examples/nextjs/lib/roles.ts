export type AppRole = 'owner' | 'admin' | 'professor' | 'member' | 'viewer';

export const ROLE_LABELS: Record<AppRole, string> = {
  owner: 'Dono',
  admin: 'Admin',
  professor: 'Professor',
  member: 'Aluno',
  viewer: 'Visitante',
};

const RANK: Record<AppRole, number> = {
  owner: 5,
  admin: 4,
  professor: 3,
  member: 2,
  viewer: 1,
};

export function roleLabel(role: string | null | undefined): string {
  if (!role) return '—';
  return ROLE_LABELS[role as AppRole] ?? role;
}

export function rank(role: string | null | undefined): number {
  if (!role) return 0;
  return RANK[role as AppRole] ?? 0;
}

export function canManageRole(callerRole: string, targetRole: string): boolean {
  return rank(callerRole) > rank(targetRole) || callerRole === 'owner';
}

export function rolesCallerCanAssign(callerRole: string): AppRole[] {
  if (callerRole === 'owner') return ['owner', 'admin', 'professor', 'member', 'viewer'];
  if (callerRole === 'admin') return ['admin', 'professor', 'member', 'viewer'];
  if (callerRole === 'professor') return ['member'];
  return [];
}

export function rolesCallerCanInvite(callerRole: string): AppRole[] {
  if (callerRole === 'owner' || callerRole === 'admin') return ['admin', 'professor', 'member', 'viewer'];
  if (callerRole === 'professor') return ['member'];
  return [];
}

export function roleBadgeClass(role: string | null | undefined): string {
  switch (role) {
    case 'owner':
      return 'bg-accent/15 text-accent border border-accent/30';
    case 'admin':
      return 'bg-primary/15 text-primary border border-primary/30';
    case 'professor':
      return 'bg-success/15 text-success border border-success/30';
    case 'member':
      return 'bg-white/8 text-foreground border border-white/15';
    case 'viewer':
      return 'bg-white/5 text-muted border border-white/10';
    default:
      return 'bg-white/5 text-muted border border-white/10';
  }
}
