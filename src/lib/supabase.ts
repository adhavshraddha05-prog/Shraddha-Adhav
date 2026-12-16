import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function cleanEnvValue(raw: string | undefined, keyName?: string): string {
  if (!raw) return '';
  let val = raw.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (val.startsWith('export ')) {
    val = val.slice('export '.length).trim();
  }
  if (keyName) {
    const eqMatch = val.match(new RegExp(`^${keyName}\\s*=\\s*(.+)$`));
    if (eqMatch) {
      val = eqMatch[1].trim();
    }
  }
  val = val.replace(/^["'`<]+|["'`>,;]+$/g, '').trim();
  if (
    !val ||
    val === 'undefined' ||
    val === 'null' ||
    val.startsWith('MY_') ||
    val.startsWith('YOUR_') ||
    val.includes('YOUR_PROJECT_ID') ||
    val.includes('YOUR_SUPABASE_ANON_KEY')
  ) {
    return '';
  }
  return val;
}

function normalizeSupabaseUrl(raw: string | undefined, keyName?: string): string {
  let val = cleanEnvValue(raw, keyName).replace(/\s+/g, '');
  if (!val) return '';
  val = val.replace(/^https?:\/(?!\/)/i, (m) => `${m}/`);
  const embeddedUrl = val.match(/https?:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[^\s"'`<>]*)?/i);
  if (embeddedUrl && !/^https?:\/\//i.test(val)) {
    val = embeddedUrl[0];
  }
  if (/^[a-z0-9]{15,30}$/i.test(val)) {
    val = `https://${val}.supabase.co`;
  } else if (!/^https?:\/\//i.test(val) && val.includes('.')) {
    val = `https://${val}`;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const dashMatch = parsed.pathname.match(/^\/dashboard\/project\/([a-z0-9]{15,30})/i);
    if (parsed.hostname === 'supabase.com' && dashMatch) {
      return `https://${dashMatch[1]}.supabase.co`;
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

function isValidAnonOrPublishableKey(raw: string | undefined, keyName?: string): string {
  const val = cleanEnvValue(raw, keyName);
  // Accepts both Supabase new sb_publishable_* keys and legacy JWT anon keys (no JWT format requirement)
  if (!val || val.length < 10) return '';
  return val;
}

const supabaseUrl = normalizeSupabaseUrl(
  import.meta.env.VITE_SUPABASE_URL as string | undefined,
  'VITE_SUPABASE_URL'
);
const supabaseAnonKey = isValidAnonOrPublishableKey(
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
  'VITE_SUPABASE_ANON_KEY'
);

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function getAppRedirectUrl(serverAppUrl?: string | null): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  if (serverAppUrl && serverAppUrl.startsWith('http')) {
    return serverAppUrl;
  }
  return '';
}
