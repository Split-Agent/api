import { supabase } from '../../config/database.js'

export interface CreateMessageDTO {
  provider: string
  provider_user_id: string
  provider_group_id?: string
  user_id?: string
  group_id?: string
  content: string
  type: 'text' | 'audio' | 'voice' | 'image' | 'document'
}

export interface Message {
  id: string
  provider: string
  provider_user_id: string
  provider_group_id: string | null
  user_id: string | null
  group_id: string | null
  content: string
  type: string
  created_at: string
}

export class MessageRepository {
  async create(data: CreateMessageDTO): Promise<Message> {
    const { data: message, error } = await supabase
      .from('messages')
      .insert(data)
      .select()
      .single()

    if (error) {
      console.error('Error creating message:', error)
      throw error
    }

    return message
  }

  async findByUserId(userId: string): Promise<Message[]> {
    const { data, error } = await supabase
      .from('messages')
      .select()
      .eq('user_id', userId)
      .order('created_at', { ascending: false })

    if (error) throw error
    return data || []
  }

  async findByGroupId(groupId: string): Promise<Message[]> {
    const { data, error } = await supabase
      .from('messages')
      .select()
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })

    if (error) throw error
    return data || []
  }
}

export const messageRepository = new MessageRepository()
