import { supabase } from '../config/database.js';

export interface GroupMemberWithUser {
  id: string;
  group_id: string;
  user_id: string;
  joined_at: string;
  user: {
    id: string;
    name: string;
    email?: string;
    pix_key?: string;
  };
}

export class GroupMembersService {
  /**
   * Add a user as a member of a group (upsert)
   */
  async addMember(groupId: string, userId: string): Promise<void> {
    const { error } = await supabase
      .from('group_members')
      .upsert(
        { group_id: groupId, user_id: userId },
        { onConflict: 'group_id,user_id' },
      );

    if (error) {
      console.error('Error adding group member:', error);
      throw error;
    }
  }

  /**
   * Get all members of a group with user details
   */
  async getMembersByGroup(groupId: string): Promise<GroupMemberWithUser[]> {
    const { data, error } = await supabase
      .from('group_members')
      .select(
        `
        id,
        group_id,
        user_id,
        joined_at,
        users (
          id,
          name,
          email,
          pix_key
        )
      `,
      )
      .eq('group_id', groupId);

    if (error) {
      console.error('Error getting group members:', error);
      throw error;
    }

    // Transform the nested users object
    return (data || []).map((member) => ({
      id: member.id,
      group_id: member.group_id,
      user_id: member.user_id,
      joined_at: member.joined_at,
      user: member.users as unknown as GroupMemberWithUser['user'],
    }));
  }

  /**
   * Check if a user is a member of a group
   */
  async isMember(groupId: string, userId: string): Promise<boolean> {
    const { data, error } = await supabase
      .from('group_members')
      .select('id')
      .eq('group_id', groupId)
      .eq('user_id', userId)
      .single();

    if (error) return false;
    return data !== null;
  }

  /**
   * Get members that need onboarding (missing email or pix_key)
   */
  async getMembersNeedingOnboarding(
    groupId: string,
  ): Promise<GroupMemberWithUser[]> {
    const members = await this.getMembersByGroup(groupId);
    return members.filter((m) => !m.user.email || !m.user.pix_key);
  }
}

export const groupMembersService = new GroupMembersService();
