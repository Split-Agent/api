import { supabase } from '../config/database';

export interface CreateUserDTO {
  name: string;
  email?: string;
  pix_key?: string;
  provider: string;
  provider_id: string;
  username?: string;
  metadata?: Record<string, any>;
}

export interface User {
  id: string;
  name: string;
  email?: string;
  pix_key?: string;
  created_at?: string;
  updated_at?: string;
}

export class UsersService {
  /**
   * Finds a user by their external provider ID (e.g., Telegram ID).
   * @param provider The provider name (e.g., 'telegram')
   * @param providerId The unique ID from the provider
   * @returns The user object if found, otherwise null
   */
  async findUserByProviderId(
    provider: string,
    providerId: string,
  ): Promise<User | null> {
    const { data, error } = await supabase
      .from('user_providers')
      .select('user_id, users(*)')
      .eq('provider', provider)
      .eq('provider_id', providerId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null; // Not found code for .single()
      throw new Error(`Error finding user by provider: ${error.message}`);
    }

    // The query returns user_id and the joined users table data
    // We want to return the user object directly
    if (data && data.users) {
      // supabase returns users as an array if it was a one-to-many, but here users is a single object due to the join on user_id?
      // Actually, depending on the relationship, it might be an object or array.
      // Since user_providers.user_id references users.id, it's a many-to-one, so data.users should be a single object.
      // Typescript might need casting if types aren't generated.
      return data.users as unknown as User;
    }

    return null;
  }

  /**
   * Registers a new user and links them to a provider.
   * If the user already exists (by some other logic, though here we assume a fresh create for the main user),
   * this function currently creates a new user and a new provider link.
   *
   * Transaction-like behavior is approximated since Supabase JS client doesn't support complex transactions easily
   * without RPCs. We create the user first, then the provider.
   */
  async registerUser(userData: CreateUserDTO): Promise<User> {
    // 1. Create the user in 'users' table
    const { data: newUser, error: userError } = await supabase
      .from('users')
      .insert({
        name: userData.name,
        email: userData.email,
        pix_key: userData.pix_key,
      })
      .select()
      .single();

    if (userError) {
      throw new Error(`Error creating user: ${userError.message}`);
    }

    if (!newUser) {
      throw new Error('User creation failed: No data returned');
    }

    // 2. Link the provider in 'user_providers' table
    const { error: providerError } = await supabase
      .from('user_providers')
      .insert({
        user_id: newUser.id,
        provider: userData.provider,
        provider_id: userData.provider_id,
        username: userData.username,
        metadata: userData.metadata || {},
      });

    if (providerError) {
      // In a real production environment, you might want to rollback the user creation here
      // await supabase.from('users').delete().eq('id', newUser.id);
      throw new Error(`Error linking provider: ${providerError.message}`);
    }

    return newUser as User;
  }

  /**
   * Update user's email
   */
  async updateEmail(userId: string, email: string): Promise<void> {
    const { error } = await supabase
      .from('users')
      .update({ email, updated_at: new Date().toISOString() })
      .eq('id', userId);

    if (error) {
      throw new Error(`Error updating email: ${error.message}`);
    }
  }

  /**
   * Update user's PIX key
   */
  async updatePixKey(userId: string, pixKey: string): Promise<void> {
    const { error } = await supabase
      .from('users')
      .update({ pix_key: pixKey, updated_at: new Date().toISOString() })
      .eq('id', userId);

    if (error) {
      throw new Error(`Error updating PIX key: ${error.message}`);
    }
  }

  /**
   * Get user with all details including email and pix_key
   */
  async getUserWithDetails(userId: string): Promise<User | null> {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', userId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Error getting user: ${error.message}`);
    }

    return data as User;
  }
}

export const usersService = new UsersService();
