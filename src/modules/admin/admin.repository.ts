import { supabase } from '../../config/database.js'

export interface AdminSummary {
  total_expenses_cents: number
  active_groups: number
  average_split_cents: number
  pending_transactions: number
}

export interface ExpenseOverTime {
  month: string
  total_cents: number
}

export interface CategoryStats {
  total_cents: number
  percentage: number
}

export interface ExpensesByCategory {
  food?: CategoryStats
  transport?: CategoryStats
  accommodation?: CategoryStats
  entertainment?: CategoryStats
  shopping?: CategoryStats
  services?: CategoryStats
  health?: CategoryStats
  other?: CategoryStats
}

export interface AdminStats {
  expenses_over_time: ExpenseOverTime[]
  expenses_by_category: ExpensesByCategory
}

export interface GroupMember {
  id: string
  name: string
  initials: string
}

export interface AdminGroup {
  id: string
  title: string | null
  status: 'active' | 'inactive'
  members_count: number
  members: GroupMember[]
  total_spent_cents: number
  created_at: string
}

export class AdminRepository {
  async getSummary(): Promise<AdminSummary> {
    // 1. Total Expenses
    const { data: expensesData, error: expensesError } = await supabase
      .from('expenses')
      .select('amount_cents')

    if (expensesError) {
      console.error('Error fetching total expenses:', expensesError)
      throw expensesError
    }

    const total_expenses_cents = (expensesData || []).reduce(
      (sum, e) => sum + e.amount_cents,
      0
    )

    // 2. Active Groups (considerando todos os grupos como ativos por enquanto)
    const { count: active_groups, error: groupsError } = await supabase
      .from('groups')
      .select('*', { count: 'exact', head: true })

    if (groupsError) {
      console.error('Error fetching active groups:', groupsError)
      throw groupsError
    }

    // 3. Average Split (média de despesas por grupo)
    const { data: groupExpenses, error: avgError } = await supabase
      .from('expenses')
      .select('group_id, amount_cents')

    if (avgError) {
      console.error('Error fetching expenses for average:', avgError)
      throw avgError
    }

    // Agrupar por group_id e calcular média
    const expensesByGroup = new Map<string, number>()
    for (const expense of groupExpenses || []) {
      const current = expensesByGroup.get(expense.group_id) || 0
      expensesByGroup.set(expense.group_id, current + expense.amount_cents)
    }

    const groupTotals = Array.from(expensesByGroup.values())
    const average_split_cents =
      groupTotals.length > 0
        ? Math.round(groupTotals.reduce((a, b) => a + b, 0) / groupTotals.length)
        : 0

    // 4. Pending Transactions
    const { count: pending_transactions, error: settlementsError } = await supabase
      .from('settlements')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending')

    if (settlementsError) {
      console.error('Error fetching pending settlements:', settlementsError)
      throw settlementsError
    }

    return {
      total_expenses_cents,
      active_groups: active_groups || 0,
      average_split_cents,
      pending_transactions: pending_transactions || 0
    }
  }

  async getStats(): Promise<AdminStats> {
    // 1. Expenses Over Time (últimos 6 meses)
    const sixMonthsAgo = new Date()
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6)

    const { data: expenses, error: expensesError } = await supabase
      .from('expenses')
      .select('amount_cents, created_at')
      .gte('created_at', sixMonthsAgo.toISOString())

    if (expensesError) {
      console.error('Error fetching expenses for stats:', expensesError)
      throw expensesError
    }

    // Agrupar por mês
    const monthlyTotals = new Map<string, number>()
    for (const expense of expenses || []) {
      const date = new Date(expense.created_at)
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      const current = monthlyTotals.get(month) || 0
      monthlyTotals.set(month, current + expense.amount_cents)
    }

    // Gerar array dos últimos 6 meses
    const expenses_over_time: ExpenseOverTime[] = []
    for (let i = 5; i >= 0; i--) {
      const date = new Date()
      date.setMonth(date.getMonth() - i)
      const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      expenses_over_time.push({
        month,
        total_cents: monthlyTotals.get(month) || 0
      })
    }

    // 2. Expenses by Category
    const { data: categoryExpenses, error: categoryError } = await supabase
      .from('expenses')
      .select('category, amount_cents')

    if (categoryError) {
      console.error('Error fetching expenses by category:', categoryError)
      throw categoryError
    }

    const categoryTotals = new Map<string, number>()
    let totalWithCategory = 0

    for (const expense of categoryExpenses || []) {
      const category = expense.category || 'other'
      const current = categoryTotals.get(category) || 0
      categoryTotals.set(category, current + expense.amount_cents)
      totalWithCategory += expense.amount_cents
    }

    // Calcular porcentagens
    const expenses_by_category: ExpensesByCategory = {}
    const categoryMap: Record<string, keyof ExpensesByCategory> = {
      food: 'food',
      transport: 'transport',
      accommodation: 'accommodation',
      entertainment: 'entertainment',
      shopping: 'shopping',
      services: 'services',
      health: 'health',
      other: 'other'
    }

    for (const [category, total_cents] of categoryTotals.entries()) {
      const key = categoryMap[category] || 'other'
      expenses_by_category[key] = {
        total_cents,
        percentage: totalWithCategory > 0 ? Math.round((total_cents / totalWithCategory) * 100) : 0
      }
    }

    return {
      expenses_over_time,
      expenses_by_category
    }
  }

  async getGroupsList(): Promise<AdminGroup[]> {
    // Buscar todos os grupos
    const { data: groups, error: groupsError } = await supabase
      .from('groups')
      .select('id, title, created_at')
      .order('created_at', { ascending: false })

    if (groupsError) {
      console.error('Error fetching groups:', groupsError)
      throw groupsError
    }

    if (!groups || groups.length === 0) {
      return []
    }

    // Para cada grupo, buscar membros e despesas
    const adminGroups: AdminGroup[] = []

    for (const group of groups) {
      // Buscar membros
      const { data: members, error: membersError } = await supabase
        .from('group_members')
        .select(`
          user_id,
          users!user_id(id, name)
        `)
        .eq('group_id', group.id)

      if (membersError) {
        console.error(`Error fetching members for group ${group.id}:`, membersError)
        continue
      }

      // Buscar total gasto
      const { data: expenses, error: expensesError } = await supabase
        .from('expenses')
        .select('amount_cents')
        .eq('group_id', group.id)

      if (expensesError) {
        console.error(`Error fetching expenses for group ${group.id}:`, expensesError)
        continue
      }

      const total_spent_cents = (expenses || []).reduce(
        (sum, e) => sum + e.amount_cents,
        0
      )

      // Formatar membros (primeiros 3 para avatares)
      const formattedMembers: GroupMember[] = []
      for (let i = 0; i < Math.min(3, (members || []).length); i++) {
        const member = members![i]
        const user = (Array.isArray(member.users) ? member.users[0] : member.users) as {
          id: string
          name: string
        } | null

        if (user) {
          const initials = user.name
            .split(' ')
            .map((n) => n[0])
            .join('')
            .toUpperCase()
            .slice(0, 2)

          formattedMembers.push({
            id: user.id,
            name: user.name,
            initials
          })
        }
      }

      adminGroups.push({
        id: group.id,
        title: group.title,
        status: 'active', // Por enquanto todos são ativos
        members_count: members?.length || 0,
        members: formattedMembers,
        total_spent_cents,
        created_at: group.created_at
      })
    }

    return adminGroups
  }

  async getAllExpenses(): Promise<any[]> {
    // Buscar todas as expenses com informações de grupo e usuário
    const { data: expenses, error: expensesError } = await supabase
      .from('expenses')
      .select(`
        *,
        paid_by:users!paid_by_user_id(id, name),
        group:groups!group_id(id, title)
      `)
      .order('created_at', { ascending: false })

    if (expensesError) {
      console.error('Error fetching all expenses:', expensesError)
      throw expensesError
    }

    return expenses || []
  }
}

export const adminRepository = new AdminRepository()
