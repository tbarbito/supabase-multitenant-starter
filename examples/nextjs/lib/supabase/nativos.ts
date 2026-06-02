// Cliente Supabase pro projeto **Nativos** (do Samir).
// Read-only via anon key — RLS bloqueia tabelas privadas (_source_ref etc).
//
// NUNCA importe service-role/secret key do projeto Nativos.
// Quem precisa de privilégio (futuro): pede pro Samir.
import { createClient } from '@supabase/supabase-js';

export function createNativosClient() {
  const url = process.env.NATIVOS_SUPABASE_URL;
  const anonKey = process.env.NATIVOS_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'NATIVOS_SUPABASE_URL e NATIVOS_SUPABASE_ANON_KEY precisam estar configurados no .env.local',
    );
  }
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type NativosTopic = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  category: 'business' | 'inner_work';
};

export type NativosCompilation = {
  id: string;
  title: string;
  body: string;
  topic_slug: string;
  language: 'en' | 'pt';
  word_count: number;
  cleaning_version: string;
  rename_map_version: string;
  merge_status: 'per_source' | 'merged';
  cleaned_at: string;
  updated_at: string;
};

export type NativosTeaching = {
  id: string;
  title: string;
  content_path: string;
  content_type:
    | 'teaching' | 'framework' | 'exercise' | 'script'
    | 'principle' | 'story' | 'reference';
  language: 'en' | 'pt';
  topic_slugs: string[];
  word_count: number;
  cleaning_version: string;
  rename_map_version: string;
  cleaned_at: string;
  updated_at: string;
};
