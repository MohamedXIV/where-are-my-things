import { z } from 'zod';
import { supabase } from './supabase';

const role = z.enum(['owner', 'editor', 'viewer']);
const memberSchema = z.object({
  id: z.string(), userId: z.string(), displayName: z.string(), role,
});
const spaceSchema = z.object({
  id: z.string(), name: z.string(), nameAr: z.string().nullable(),
  isPersonal: z.boolean(), role, members: z.array(memberSchema),
});
const spacesSchema = z.array(spaceSchema);
const inviteSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), expiresAt: z.string() });

export type AccountSpace = z.infer<typeof spaceSchema>;
export type FamilyRole = 'editor' | 'viewer';

async function call(name: string, args?: Record<string, unknown>): Promise<unknown> {
  if (!supabase) throw new Error('Cloud backend not configured');
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

export const accountService = {
  async bootstrap(): Promise<AccountSpace[]> {
    return spacesSchema.parse(await call('account_bootstrap'));
  },
  async list(): Promise<AccountSpace[]> {
    return spacesSchema.parse(await call('account_spaces'));
  },
  async createFamily(name: string): Promise<string> {
    return z.string().parse(await call('create_family_space', { p_name: name.trim() }));
  },
  async createInvite(spaceId: string, email: string, role: FamilyRole) {
    return inviteSchema.parse(await call('create_space_invite', {
      p_space_id: spaceId, p_email: email.trim(), p_role: role,
    }));
  },
  async acceptInvite(token: string): Promise<string> {
    return z.string().parse(await call('accept_space_invite', { p_token: token.trim() }));
  },
  async setRole(spaceId: string, userId: string, role: FamilyRole): Promise<void> {
    await call('set_family_member_role', { p_space_id: spaceId, p_user_id: userId, p_role: role });
  },
};
