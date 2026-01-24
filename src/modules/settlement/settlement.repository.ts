import { supabase } from '../../config/database.js';
import {
  expenseRepository,
  UserBalance,
} from '../expense/expense.repository.js';

export interface Settlement {
  id: string;
  group_id: string;
  from_user_id: string;
  to_user_id: string;
  amount_cents: number;
  status: 'pending' | 'paid' | 'cancelled';
  paid_at: string | null;
  pix_code: string | null;
  created_at: string;
  updated_at: string;
}

export interface SettlementWithUsers extends Settlement {
  from_user: { name: string } | null;
  to_user: { name: string } | null;
}

export interface CreateSettlementDTO {
  group_id: string;
  from_user_id: string;
  to_user_id: string;
  amount_cents: number;
  status?: 'pending' | 'paid' | 'cancelled';
  pix_code?: string;
}

export interface UpdateSettlementDTO {
  status?: 'pending' | 'paid' | 'cancelled';
  paid_at?: string;
  pix_code?: string;
}

export class SettlementRepository {
  async findByGroup(groupId: string): Promise<SettlementWithUsers[]> {
    const { data, error } = await supabase
      .from('settlements')
      .select(
        `
        *,
        from_user:users!from_user_id(name),
        to_user:users!to_user_id(name)
      `,
      )
      .eq('group_id', groupId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching settlements:', error);
      throw error;
    }

    return data || [];
  }

  async findById(id: string): Promise<Settlement | null> {
    const { data, error } = await supabase
      .from('settlements')
      .select()
      .eq('id', id)
      .single();

    if (error) return null;
    return data;
  }

  async create(dto: CreateSettlementDTO): Promise<Settlement> {
    const { data, error } = await supabase
      .from('settlements')
      .insert(dto)
      .select()
      .single();

    if (error) {
      console.error('Error creating settlement:', error);
      throw error;
    }

    console.log(`[SettlementRepository] Created settlement: ${data.id}`);
    return data;
  }

  async createMultiple(
    settlements: CreateSettlementDTO[],
  ): Promise<Settlement[]> {
    if (settlements.length === 0) return [];

    const { data, error } = await supabase
      .from('settlements')
      .insert(settlements)
      .select();

    if (error) {
      console.error('Error creating settlements:', error);
      throw error;
    }

    return data || [];
  }

  async update(id: string, dto: UpdateSettlementDTO): Promise<Settlement> {
    const updateData: Record<string, unknown> = {
      ...dto,
      updated_at: new Date().toISOString(),
    };

    // Auto-set paid_at when status changes to 'paid'
    if (dto.status === 'paid' && !dto.paid_at) {
      updateData.paid_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from('settlements')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating settlement:', error);
      throw error;
    }

    return data;
  }

  async delete(id: string): Promise<void> {
    const { error } = await supabase.from('settlements').delete().eq('id', id);

    if (error) {
      console.error('Error deleting settlement:', error);
      throw error;
    }
  }

  async deletePendingByGroup(groupId: string): Promise<void> {
    const { error } = await supabase
      .from('settlements')
      .delete()
      .eq('group_id', groupId)
      .eq('status', 'pending');

    if (error) {
      console.error('Error deleting pending settlements:', error);
      throw error;
    }
  }

  async calculateForGroup(
    groupId: string,
    groupTitle?: string,
  ): Promise<CreateSettlementDTO[]> {
    // 1. Obter balance de cada usuário
    const balances = await expenseRepository.getGroupBalance(groupId);

    if (balances.length === 0) {
      return [];
    }

    // 2. Separar credores (balance > 0) e devedores (balance < 0)
    const creditors: UserBalance[] = balances
      .filter((b) => b.balance_cents > 0) // Should have pix_key? Maybe check later
      .sort((a, b) => b.balance_cents - a.balance_cents); // Maior crédito primeiro

    const debtors: UserBalance[] = balances
      .filter((b) => b.balance_cents < 0)
      .sort((a, b) => a.balance_cents - b.balance_cents); // Maior dívida primeiro

    // 3. Criar settlements emparelhando devedores com credores
    const settlements: CreateSettlementDTO[] = [];

    // Cópias mutáveis para manipulação
    const creditorBalances = creditors.map((c) => ({ ...c }));
    const debtorBalances = debtors.map((d) => ({ ...d }));

    // Import dynamic if possible, or static at top.
    // Since we are in ESM, proper import is needed.
    // Assuming 'pix-payload' is available.
    // For now we will add the import at top of file separately, using here assuming it exists

    for (const debtor of debtorBalances) {
      let debtRemaining = Math.abs(debtor.balance_cents);

      for (const creditor of creditorBalances) {
        if (debtRemaining <= 0) break;
        if (creditor.balance_cents <= 0) continue;

        const transferAmount = Math.min(debtRemaining, creditor.balance_cents);

        if (transferAmount > 0) {
          let pixCode: string | undefined;

          // Generate PIX code if creditor has key
          // Generate PIX code if creditor has key
          if (creditor.pix_key) {
            try {
              const { payload } = await import('pix-payload');

              const pixData = payload({
                key: creditor.pix_key,
                name: creditor.user_name,
                city: 'Sao Paulo', // Use non-accented city just in case
                amount: parseFloat((transferAmount / 100).toFixed(2)),
                description: groupTitle
                  ? `Payment for ${groupTitle}`
                  : `Payment from ${debtor.user_name}`,
                transactionId: 'SPLIT' + Date.now().toString().slice(-10), // alphanumeric transaction ID
              });

              pixCode = pixData;
            } catch (e) {
              console.error('Error generating PIX:', e);
            }
          }

          settlements.push({
            group_id: groupId,
            from_user_id: debtor.user_id,
            to_user_id: creditor.user_id,
            amount_cents: transferAmount,
            pix_code: pixCode,
          });

          debtRemaining -= transferAmount;
          creditor.balance_cents -= transferAmount;
        }
      }
    }

    return settlements;
  }
}

export const settlementRepository = new SettlementRepository();
