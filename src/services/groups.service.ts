import { supabase } from '../config/database.js';
import { groupRepository, Group } from '../modules/group/group.repository.js';

export interface GroupWithDetails extends Group {
  members_count?: number;
}

export class GroupsService {
  /**
   * Find or create a group by provider and external ID
   */
  async findOrCreateGroup(
    provider: string,
    externalId: string,
    title?: string,
  ): Promise<Group> {
    return groupRepository.findOrCreate({
      provider,
      provider_id: externalId,
      title,
    });
  }

  /**
   * Check if a group is already registered
   */
  async isGroupRegistered(
    provider: string,
    externalId: string,
  ): Promise<boolean> {
    const group = await groupRepository.findByProvider(provider, externalId);
    return group !== null;
  }

  /**
   * Get group by provider and external ID
   */
  async getGroupByProvider(
    provider: string,
    externalId: string,
  ): Promise<Group | null> {
    return groupRepository.findByProvider(provider, externalId);
  }

  /**
   * Get group by ID
   */
  async getGroupById(id: string): Promise<Group | null> {
    return groupRepository.findById(id);
  }

  /**
   * Update group title
   */
  async updateTitle(groupId: string, title: string): Promise<void> {
    const { error } = await supabase
      .from('groups')
      .update({ title, updated_at: new Date().toISOString() })
      .eq('id', groupId);

    if (error) {
      console.error('Error updating group title:', error);
      throw error;
    }
  }
}

export const groupsService = new GroupsService();
