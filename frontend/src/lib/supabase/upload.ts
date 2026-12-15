import { PHOTOS_BUCKET } from "./config";
import { supabase } from "./client";

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** Качва снимка в photos/{uid}/…; политиките в supabase/migrations налагат същите ограничения. */
export async function uploadPhoto(uid: string, file: File, prefix: string): Promise<string> {
  const client = supabase();
  if (!client) throw new Error("storage_unavailable");
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
  const path = `${uid}/${prefix}-${Date.now()}.${extension}`;
  const bucket = client.storage.from(PHOTOS_BUCKET);
  const { error } = await bucket.upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}
