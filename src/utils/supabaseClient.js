import { createClient } from '@supabase/supabase-js';
import { authSessionStorage, getSupabaseAuthStorageKey } from './authSessionStorage';

export const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ||
  'https://mrfnuaysydeyxlqzzint.supabase.co';
export const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  '';

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Supabase env vars missing. Check .env.local in the project root.');
}

const unavailableAuth = {
  async getSession() {
    return { data: { session: null }, error: null };
  },
  async getUser() {
    return { data: { user: null }, error: null };
  },
  async signOut() {
    return { error: null };
  },
  async signInWithPassword() {
    return { data: { user: null }, error: new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.') };
  },
  async signInWithOAuth() {
    return { data: { provider: null, url: null }, error: new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.') };
  },
  async signUp() {
    return { data: { user: null }, error: new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.') };
  },
};

export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storage: authSessionStorage,
        storageKey: getSupabaseAuthStorageKey(supabaseUrl),
      },
    })
  : { auth: unavailableAuth };