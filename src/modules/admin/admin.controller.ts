import { FastifyRequest, FastifyReply } from 'fastify'
import { adminRepository } from './admin.repository.js'

export class AdminController {
  async summary(request: FastifyRequest, reply: FastifyReply) {
    try {
      const summary = await adminRepository.getSummary()
      return reply.send(summary)
    } catch (error) {
      console.error('Error in admin summary:', error)
      return reply.status(500).send({ error: 'Failed to fetch admin summary' })
    }
  }

  async stats(request: FastifyRequest, reply: FastifyReply) {
    try {
      const stats = await adminRepository.getStats()
      return reply.send(stats)
    } catch (error) {
      console.error('Error in admin stats:', error)
      return reply.status(500).send({ error: 'Failed to fetch admin stats' })
    }
  }

  async getGroups(request: FastifyRequest, reply: FastifyReply) {
    try {
      const groups = await adminRepository.getGroupsList()
      return reply.send(groups)
    } catch (error) {
      console.error('Error in admin getGroups:', error)
      return reply.status(500).send({ error: 'Failed to fetch groups list' })
    }
  }

  async getTransactions(request: FastifyRequest, reply: FastifyReply) {
    try {
      const expenses = await adminRepository.getAllExpenses()
      return reply.send(expenses)
    } catch (error) {
      console.error('Error in admin getTransactions:', error)
      return reply.status(500).send({ error: 'Failed to fetch transactions' })
    }
  }
}
