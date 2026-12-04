import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import {supabaseUrl,supabaseAnonKey,isSupabaseConfigured} from './backendConfig';
export {isSupabaseConfigured} from './backendConfig';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
