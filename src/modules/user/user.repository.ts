import { supabase } from '../../config/database.js';

export interface User {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface UserProvider {
  id: string;
  user_id: string;
  provider: string;
  provider_id: string;
  username?: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface FindOrCreateUserDTO {
  provider: string;
  provider_id: string;
  name: string;
  username?: string;
}

export class UserRepository {
  async findByProvider(
    provider: string,
    providerId: string,
  ): Promise<User | null> {
    const { data, error } = await supabase
      .from('user_providers')
      .select('user_id, users(*)')
      .eq('provider', provider)
      .eq('provider_id', providerId)
      .single();

    if (error || !data) return null;
    const val = (data as any).users;
    return (Array.isArray(val) ? val[0] : val) as User;
  }

  async findOrCreate(dto: FindOrCreateUserDTO): Promise<User> {
    const existing = await this.findByProvider(dto.provider, dto.provider_id);
    if (existing) return existing;

    // Create new user
    const { data: user, error: userError } = await supabase
      .from('users')
      .insert({ name: dto.name })
      .select()
      .single();

    if (userError || !user) {
      console.error('Error creating user:', userError);
      throw userError;
    }

    // Create user provider link
    const { error: providerError } = await supabase
      .from('user_providers')
      .insert({
        user_id: user.id,
        provider: dto.provider,
        provider_id: dto.provider_id,
        username: dto.username,
      });

    if (providerError) {
      console.error('Error creating user provider:', providerError);
      throw providerError;
    }

    console.log(
      `[UserRepository] Created new user: ${user.id} (${dto.provider}:${dto.provider_id})`,
    );
    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    const { data, error } = await supabase
      .from('users')
      .select()
      .eq('email', email)
      .single();

    if (error) return null;
    return data;
  }

  async findById(id: string): Promise<User | null> {
    const { data, error } = await supabase
      .from('users')
      .select()
      .eq('id', id)
      .single();

    if (error) return null;
    return data;
  }
}

export const userRepository = new UserRepository();
