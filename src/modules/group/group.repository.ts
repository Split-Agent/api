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

  /**
   * Get all members of a group with their user info
   */
  async getMembers(
    groupId: string,
  ): Promise<Array<{ userId: string; userName: string }>> {
    const { data: members, error } = await supabase
      .from('group_members')
      .select(
        `
        user_id,
        users!user_id(id, name)
      `,
      )
      .eq('group_id', groupId);

    if (error || !members) {
      console.error('Error getting group members:', error);
      return [];
    }

    const result: Array<{ userId: string; userName: string }> = [];
    for (const member of members) {
      const user = (
        Array.isArray(member.users) ? member.users[0] : member.users
      ) as { id: string; name: string } | null;
      if (user) {
        result.push({ userId: user.id, userName: user.name });
      }
    }

    return result;
  }

  /**
   * Calculate Levenshtein distance between two strings
   * Used for fuzzy matching
   */
  private levenshteinDistance(str1: string, str2: string): number {
    const m = str1.length;
    const n = str2.length;
    const dp: number[][] = Array(m + 1)
      .fill(null)
      .map(() => Array(n + 1).fill(0));

    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (str1[i - 1] === str2[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1];
        } else {
          dp[i][j] = 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
        }
      }
    }
    return dp[m][n];
  }

  /**
   * Calculate similarity score between two strings (0 to 1, where 1 is exact match)
   */
  private stringSimilarity(str1: string, str2: string): number {
    const maxLen = Math.max(str1.length, str2.length);
    if (maxLen === 0) return 1;
    const distance = this.levenshteinDistance(str1, str2);
    return 1 - distance / maxLen;
  }

  /**
   * Find a group member by their name or username
   * Searches both the user's name and their provider usernames (case-insensitive)
   * Supports fuzzy matching for partial names and typos
   */
  async findMemberByNameOrUsername(
    groupId: string,
    nameOrUsername: string,
  ): Promise<{ userId: string; userName: string } | null> {
    // Normalize the search term - remove @ prefix if present
    const searchTerm = nameOrUsername.replace(/^@/, '').toLowerCase().trim();

    if (!searchTerm) return null;

    // First, get all members of the group with their user info
    const { data: members, error } = await supabase
      .from('group_members')
      .select(
        `
        user_id,
        users!user_id(id, name)
      `,
      )
      .eq('group_id', groupId);

    if (error || !members) {
      console.error('Error finding group members:', error);
      return null;
    }

    // Build a list of candidates with their match scores
    type Candidate = { userId: string; userName: string; score: number };
    const candidates: Candidate[] = [];

    for (const member of members) {
      const user = (
        Array.isArray(member.users) ? member.users[0] : member.users
      ) as { id: string; name: string } | null;
      if (!user) continue;

      const nameLower = user.name.toLowerCase();
      const nameWords = nameLower.split(/\s+/);
      let bestScore = 0;

      // Priority 1: Exact full name match (score: 1.0)
      if (nameLower === searchTerm) {
        bestScore = 1.0;
      }
      // Priority 2: Exact word match (e.g., "Bruno" matches "Bruno Orlandi") (score: 0.95)
      else if (nameWords.some((word) => word === searchTerm)) {
        bestScore = 0.95;
      }
      // Priority 3: Name starts with search term (score: 0.9)
      else if (nameLower.startsWith(searchTerm)) {
        bestScore = 0.9;
      }
      // Priority 4: Any word starts with search term (score: 0.85)
      else if (nameWords.some((word) => word.startsWith(searchTerm))) {
        bestScore = 0.85;
      }
      // Priority 5: Name contains search term (score: 0.8)
      else if (nameLower.includes(searchTerm)) {
        bestScore = 0.8;
      }
      // Priority 6: Fuzzy match on full name (score based on similarity * 0.7)
      else {
        const fullNameSimilarity = this.stringSimilarity(nameLower, searchTerm);
        if (fullNameSimilarity > 0.5) {
          bestScore = Math.max(bestScore, fullNameSimilarity * 0.7);
        }

        // Also check fuzzy match on individual words
        for (const word of nameWords) {
          const wordSimilarity = this.stringSimilarity(word, searchTerm);
          if (wordSimilarity > 0.6) {
            bestScore = Math.max(bestScore, wordSimilarity * 0.75);
          }
        }
      }

      if (bestScore > 0) {
        candidates.push({
          userId: user.id,
          userName: user.name,
          score: bestScore,
        });
      }
    }

    // If we found candidates by name, return the best match
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      const best = candidates[0];
      // Only return if score is good enough (above 0.4 threshold)
      if (best.score >= 0.4) {
        console.log(
          `[GroupRepository] Matched "${nameOrUsername}" to "${best.userName}" with score ${best.score.toFixed(2)}`,
        );
        return { userId: best.userId, userName: best.userName };
      }
    }

    // If no name match, check usernames in user_providers
    for (const member of members) {
      const user = (
        Array.isArray(member.users) ? member.users[0] : member.users
      ) as { id: string; name: string } | null;
      if (!user) continue;

      const { data: providers } = await supabase
        .from('user_providers')
        .select('username')
        .eq('user_id', user.id);

      if (providers) {
        for (const provider of providers) {
          if (!provider.username) continue;
          const usernameLower = provider.username.toLowerCase();

          // Check exact match, starts with, contains, or fuzzy
          if (
            usernameLower === searchTerm ||
            usernameLower.startsWith(searchTerm) ||
            usernameLower.includes(searchTerm) ||
            this.stringSimilarity(usernameLower, searchTerm) > 0.7
          ) {
            console.log(
              `[GroupRepository] Matched "${nameOrUsername}" to "${user.name}" via username "${provider.username}"`,
            );
            return { userId: user.id, userName: user.name };
          }
        }
      }
    }

    console.log(
      `[GroupRepository] No match found for "${nameOrUsername}" in group ${groupId}`,
    );
    return null;
  }
}

export const groupRepository = new GroupRepository();
