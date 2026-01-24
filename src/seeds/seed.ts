import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

async function seed() {
  console.log('🌱 Starting seed...\n')

  // 1. Criar ou buscar usuários
  console.log('Creating users...')
  
  const usersData = [
    { name: 'Ana Silva', email: 'ana@test.com', pix_key: 'ana@pix.com' },
    { name: 'Beto Santos', email: 'beto@test.com', pix_key: 'beto@pix.com' },
    { name: 'Carlos Lima', email: 'carlos@test.com', pix_key: 'carlos@pix.com' }
  ]

  const users: Array<{ id: string; name: string; email: string; pix_key: string }> = []
  for (const userData of usersData) {
    // Verificar se usuário já existe pelo email
    const { data: existing } = await supabase
      .from('users')
      .select()
      .eq('email', userData.email)
      .single()

    if (existing) {
      console.log(`   - ${userData.name} já existe (${existing.id})`)
      users.push(existing)
    } else {
      const { data: created, error } = await supabase
        .from('users')
        .insert(userData)
        .select()
        .single()

      if (error) {
        console.error(`Error creating user ${userData.name}:`, error)
        return
      }
      console.log(`   - ${userData.name} criado (${created.id})`)
      users.push(created)
    }
  }

  console.log(`✅ ${users.length} users ready`)

  // 2. Criar ou buscar grupo
  console.log('\nCreating group...')
  
  const { data: existingGroup } = await supabase
    .from('groups')
    .select()
    .eq('provider', 'telegram')
    .eq('external_id', 'test-group-123')
    .single()

  let group = existingGroup

  if (!group) {
    const { data: created, error } = await supabase
      .from('groups')
      .insert({
        provider: 'telegram',
        external_id: 'test-group-123',
        title: 'Viagem SP - Teste'
      })
      .select()
      .single()

    if (error) {
      console.error('Error creating group:', error)
      return
    }
    group = created
    console.log(`✅ Created group: ${group.title} (${group.id})`)
  } else {
    console.log(`✅ Group already exists: ${group.title} (${group.id})`)
  }

  // 3. Adicionar membros ao grupo
  console.log('\nAdding members to group...')
  
  for (const user of users) {
    const { data: existingMember } = await supabase
      .from('group_members')
      .select()
      .eq('group_id', group.id)
      .eq('user_id', user.id)
      .single()

    if (!existingMember) {
      const { error } = await supabase
        .from('group_members')
        .insert({ group_id: group.id, user_id: user.id })

      if (error) {
        console.error(`Error adding member ${user.name}:`, error)
      } else {
        console.log(`   - ${user.name} adicionado`)
      }
    } else {
      console.log(`   - ${user.name} já é membro`)
    }
  }

  console.log(`✅ Members ready`)

  // 4. Limpar despesas antigas do grupo de teste
  console.log('\nCleaning old test expenses...')
  await supabase
    .from('expenses')
    .delete()
    .eq('group_id', group.id)

  // 5. Criar despesas de exemplo
  console.log('Creating expenses...')
  const [ana, beto, carlos] = users

  const expenses = [
    {
      group_id: group.id,
      paid_by_user_id: ana.id,
      description: 'Jantar no restaurante',
      amount_cents: 15000, // R$ 150,00
      category: 'food' as const
    },
    {
      group_id: group.id,
      paid_by_user_id: beto.id,
      description: 'Uber para o hotel',
      amount_cents: 9000, // R$ 90,00
      category: 'transport' as const
    },
    {
      group_id: group.id,
      paid_by_user_id: carlos.id,
      description: 'Lanche na padaria',
      amount_cents: 6000, // R$ 60,00
      category: 'food' as const
    }
  ]

  const { data: createdExpenses, error: expensesError } = await supabase
    .from('expenses')
    .insert(expenses)
    .select()

  if (expensesError) {
    console.error('Error creating expenses:', expensesError)
    return
  }

  console.log(`✅ Created ${createdExpenses.length} expenses`)
  createdExpenses.forEach(e => {
    const payer = users.find(u => u.id === e.paid_by_user_id)
    console.log(`   - ${e.description}: R$ ${(e.amount_cents / 100).toFixed(2)} (${payer?.name})`)
  })

  // 6. Limpar settlements antigos
  console.log('\nCleaning old settlements...')
  await supabase
    .from('settlements')
    .delete()
    .eq('group_id', group.id)

  // 7. Resumo
  const total = expenses.reduce((sum, e) => sum + e.amount_cents, 0)
  const perPerson = total / users.length

  console.log('\n' + '='.repeat(50))
  console.log('📊 RESUMO DO SEED')
  console.log('='.repeat(50))
  console.log(`\nGrupo: ${group.title}`)
  console.log(`Group ID: ${group.id}`)
  console.log(`\nMembros:`)
  users.forEach(u => console.log(`  - ${u.name}: ${u.id}`))
  console.log(`\nTotal despesas: R$ ${(total / 100).toFixed(2)}`)
  console.log(`Por pessoa: R$ ${(perPerson / 100).toFixed(2)}`)
  
  console.log('\n📝 BALANCES ESPERADOS:')
  console.log(`  - Ana: +R$ ${((15000 - perPerson) / 100).toFixed(2)} (pagou 150, deve 100)`)
  console.log(`  - Beto: -R$ ${((perPerson - 9000) / 100).toFixed(2)} (pagou 90, deve 100)`)
  console.log(`  - Carlos: -R$ ${((perPerson - 6000) / 100).toFixed(2)} (pagou 60, deve 100)`)

  console.log('\n🔗 COPIE PARA O POSTMAN:')
  console.log(`  groupId: ${group.id}`)
  console.log(`  userId1 (Ana): ${ana.id}`)
  console.log(`  userId2 (Beto): ${beto.id}`)

  console.log('\n✨ Seed completed!')
}

seed().catch(console.error)
