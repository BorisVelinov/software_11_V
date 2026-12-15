/** Публични настройки на Supabase. Ключът е publishable: браузърът има само права за четене (RLS). */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);
export const PHOTOS_BUCKET = "photos";
