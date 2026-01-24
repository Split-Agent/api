import { supabase } from '../../config/database.js';

export type ExpenseCategory = 
  | 'food' 
  | 'transport' 
  | 'accommodation' 
  | 'entertainment' 
  | 'shopping' 
  | 'services' 
  | 'health' 
  | 'other'

export interface Expense {
  id: string
  group_id: string
  paid_by_user_id: string
  description: string
  amount_cents: number
  category: ExpenseCategory | null
  created_at: string
  updated_at: string
}

export interface ExpenseWithPayer extends Expense {
  paid_by: { name: string } | null;
}

export interface CreateExpenseDTO {
  group_id: string
  paid_by_user_id: string
  description: string
  amount_cents: number
  category?: ExpenseCategory
}

export interface UpdateExpenseDTO {
  description?: string
  amount_cents?: number
  category?: ExpenseCategory
}

export interface UserBalance {
  user_id: string;
  user_name: string;
  pix_key?: string;
  total_paid_cents: number;
  share_cents: number;
  balance_cents: number;
}

export class ExpenseRepository {
  async findByGroup(groupId: string): Promise<ExpenseWithPayer[]> {
    const { data, error } = await supabase
      .from('expenses')
      .select(
        `
        *,
        paid_by:users!paid_by_user_id(name)
      `,
      )
      .eq('group_id', groupId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching expenses:', error);
      throw error;
    }

    return data || [];
  }

  async findById(id: string): Promise<Expense | null> {
    const { data, error } = await supabase
      .from('expenses')
      .select()
      .eq('id', id)
      .single();

    if (error) return null;
    return data;
  }

  async create(dto: CreateExpenseDTO): Promise<Expense> {
    const { data, error } = await supabase
      .from('expenses')
      .insert(dto)
      .select()
      .single();

    if (error) {
      console.error('Error creating expense:', error);
      throw error;
    }

    console.log(
      `[ExpenseRepository] Created expense: ${data.id} (${dto.description})`,
    );
    return data;
  }

  async update(id: string, dto: UpdateExpenseDTO): Promise<Expense> {
    const { data, error } = await supabase
      .from('expenses')
      .update({ ...dto, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating expense:', error);
      throw error;
    }

    return data;
  }

  async delete(id: string): Promise<void> {
    const { error } = await supabase.from('expenses').delete().eq('id', id);

    if (error) {
      console.error('Error deleting expense:', error);
      throw error;
    }
  }

  async getGroupBalance(groupId: string): Promise<UserBalance[]> {
    // 1. Buscar todos os membros do grupo
    const { data: members, error: membersError } = await supabase
      .from('group_members')
      .select(
        `
        user_id,
        users!user_id(name, pix_key)
      `,
      )
      .eq('group_id', groupId);

    if (membersError) {
      console.error('Error fetching group members:', membersError);
      throw membersError;
    }

    if (!members || members.length === 0) {
      return [];
    }

    // 2. Buscar todas as despesas do grupo
    const { data: expenses, error: expensesError } = await supabase
      .from('expenses')
      .select('paid_by_user_id, amount_cents')
      .eq('group_id', groupId);

    if (expensesError) {
      console.error('Error fetching expenses:', expensesError);
      throw expensesError;
    }

    // 3. Calcular total de despesas
    const totalExpenses = (expenses || []).reduce(
      (sum, e) => sum + e.amount_cents,
      0,
    );

    // 4. Calcular quanto cada membro deve (divisão igualitária)
    const memberCount = members.length;
    const sharePerMember = Math.floor(totalExpenses / memberCount);

    // 5. Calcular quanto cada membro pagou
    const paidByUser = new Map<string, number>();
    for (const expense of expenses || []) {
      const current = paidByUser.get(expense.paid_by_user_id) || 0;
      paidByUser.set(expense.paid_by_user_id, current + expense.amount_cents);
    }

    // 6. Calcular balance de cada membro (pagou - deve)
    const balances: UserBalance[] = members.map((member) => {
      const user = (Array.isArray(member.users) ? member.users[0] : member.users) as { name: string; pix_key?: string } | null
      const totalPaid = paidByUser.get(member.user_id) || 0;
      const balance = totalPaid - sharePerMember;

      return {
        user_id: member.user_id,
        user_name: user?.name || 'Unknown',
        pix_key: user?.pix_key,
        total_paid_cents: totalPaid,
        share_cents: sharePerMember,
        balance_cents: balance,
      };
    });

    return balances;
  }
}

export const expenseRepository = new ExpenseRepository();
