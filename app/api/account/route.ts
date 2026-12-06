import { currentUserId } from '@/lib/supabase/server';
import { adminClient } from '@/server/quota';

/** Permanently deletes the signed-in user's account, profile picture, profile and usage history. */
export async function DELETE() {
  const userId = await currentUserId().catch(() => null);
  if (!userId) return Response.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  try {
    const admin = adminClient();
    // Pictures first (Storage isn't removed by the cascade). A failure here shouldn't keep the account alive.
    const { data: files } = await admin.storage.from('avatars').list(userId, { limit: 100 });
    if (files?.length) await admin.storage.from('avatars').remove(files.map((f) => `${userId}/${f.name}`));
    const { error } = await admin.auth.admin.deleteUser(userId); // profiles + daily_usage go with it (on delete cascade)
    if (error) throw error;
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[account] delete failed:', err);
    return Response.json({ error: 'FAILED' }, { status: 500 });
  }
}
