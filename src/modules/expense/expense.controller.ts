import { FastifyRequest, FastifyReply } from 'fastify'
import { expenseRepository, CreateExpenseDTO, UpdateExpenseDTO } from './expense.repository.js'

export class ExpenseController {
  async findByGroup(request: FastifyRequest<{ Params: { groupId: string } }>, reply: FastifyReply) {
    try {
      const { groupId } = request.params
      const expenses = await expenseRepository.findByGroup(groupId)
      return reply.send(expenses)
    } catch (error) {
      console.error('Error in findByGroup:', error)
      return reply.status(500).send({ error: 'Failed to fetch expenses' })
    }
  }

  async findOne(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    try {
      const { id } = request.params
      const expense = await expenseRepository.findById(id)

      if (!expense) {
        return reply.status(404).send({ error: 'Expense not found' })
      }

      return reply.send(expense)
    } catch (error) {
      console.error('Error in findOne:', error)
      return reply.status(500).send({ error: 'Failed to fetch expense' })
    }
  }

  async create(request: FastifyRequest<{ Body: CreateExpenseDTO }>, reply: FastifyReply) {
    try {
      const dto = request.body

      if (!dto.group_id || !dto.paid_by_user_id || !dto.description || !dto.amount_cents) {
        return reply.status(400).send({ error: 'Missing required fields: group_id, paid_by_user_id, description, amount_cents' })
      }

      if (dto.amount_cents <= 0) {
        return reply.status(400).send({ error: 'amount_cents must be greater than 0' })
      }

      const expense = await expenseRepository.create(dto)
      return reply.status(201).send(expense)
    } catch (error) {
      console.error('Error in create:', error)
      return reply.status(500).send({ error: 'Failed to create expense' })
    }
  }

  async update(request: FastifyRequest<{ Params: { id: string }; Body: UpdateExpenseDTO }>, reply: FastifyReply) {
    try {
      const { id } = request.params
      const dto = request.body

      const existing = await expenseRepository.findById(id)
      if (!existing) {
        return reply.status(404).send({ error: 'Expense not found' })
      }

      if (dto.amount_cents !== undefined && dto.amount_cents <= 0) {
        return reply.status(400).send({ error: 'amount_cents must be greater than 0' })
      }

      const expense = await expenseRepository.update(id, dto)
      return reply.send(expense)
    } catch (error) {
      console.error('Error in update:', error)
      return reply.status(500).send({ error: 'Failed to update expense' })
    }
  }

  async delete(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    try {
      const { id } = request.params

      const existing = await expenseRepository.findById(id)
      if (!existing) {
        return reply.status(404).send({ error: 'Expense not found' })
      }

      await expenseRepository.delete(id)
      return reply.status(204).send()
    } catch (error) {
      console.error('Error in delete:', error)
      return reply.status(500).send({ error: 'Failed to delete expense' })
    }
  }

  async getGroupBalance(request: FastifyRequest<{ Params: { groupId: string } }>, reply: FastifyReply) {
    try {
      const { groupId } = request.params
      const balances = await expenseRepository.getGroupBalance(groupId)
      return reply.send(balances)
    } catch (error) {
      console.error('Error in getGroupBalance:', error)
      return reply.status(500).send({ error: 'Failed to calculate balance' })
    }
  }
}
