import { supabase } from '../../config/database.js';

export interface Group {
  id: string;
  provider: string;
  external_id: string;
  title?: string;
  created_at: string;
  updated_at: string;
}

export interface GroupMember {
  id: string;
  group_id: string;
  user_id: string;
  joined_at: string;
}

export interface FindOrCreateGroupDTO {
  provider: string;
  external_id: string;
  title?: string;
}

export class GroupRepository {
  async findByProvider(
    provider: string,
    externalId: string,
  ): Promise<Group | null> {
    const { data, error } = await supabase
      .from('groups')
      .select()
      .eq('provider', provider)
      .eq('external_id', externalId)
      .single();

    if (error || !data) return null;
    return data;
  }

  async findOrCreate(dto: FindOrCreateGroupDTO): Promise<Group> {
    const existing = await this.findByProvider(dto.provider, dto.external_id);
    if (existing) return existing;

    const { data: group, error } = await supabase
      .from('groups')
      .insert({
        provider: dto.provider,
        external_id: dto.external_id,
        title: dto.title,
      })
      .select()
      .single();

    if (error || !group) {
      console.error('Error creating group:', error);
      throw error;
    }

    console.log(
      `[GroupRepository] Created new group: ${group.id} (${dto.provider}:${dto.external_id})`,
    );
    return group;
  }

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

  async findById(id: string): Promise<Group | null> {
    const { data, error } = await supabase
      .from('groups')
      .select()
      .eq('id', id)
      .single();

    if (error) return null;
    return data;
  }
}

export const groupRepository = new GroupRepository();
