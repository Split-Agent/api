import { FastifyRequest, FastifyReply } from 'fastify'
import { settlementRepository, CreateSettlementDTO, UpdateSettlementDTO } from './settlement.repository.js'

export class SettlementController {
  async findByGroup(request: FastifyRequest<{ Params: { groupId: string } }>, reply: FastifyReply) {
    try {
      const { groupId } = request.params
      const settlements = await settlementRepository.findByGroup(groupId)
      return reply.send(settlements)
    } catch (error) {
      console.error('Error in findByGroup:', error)
      return reply.status(500).send({ error: 'Failed to fetch settlements' })
    }
  }

  async findOne(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    try {
      const { id } = request.params
      const settlement = await settlementRepository.findById(id)

      if (!settlement) {
        return reply.status(404).send({ error: 'Settlement not found' })
      }

      return reply.send(settlement)
    } catch (error) {
      console.error('Error in findOne:', error)
      return reply.status(500).send({ error: 'Failed to fetch settlement' })
    }
  }

  async create(request: FastifyRequest<{ Body: CreateSettlementDTO }>, reply: FastifyReply) {
    try {
      const dto = request.body

      if (!dto.group_id || !dto.from_user_id || !dto.to_user_id || !dto.amount_cents) {
        return reply.status(400).send({ error: 'Missing required fields: group_id, from_user_id, to_user_id, amount_cents' })
      }

      if (dto.from_user_id === dto.to_user_id) {
        return reply.status(400).send({ error: 'from_user_id and to_user_id cannot be the same' })
      }

      if (dto.amount_cents <= 0) {
        return reply.status(400).send({ error: 'amount_cents must be greater than 0' })
      }

      const settlement = await settlementRepository.create(dto)
      return reply.status(201).send(settlement)
    } catch (error) {
      console.error('Error in create:', error)
      return reply.status(500).send({ error: 'Failed to create settlement' })
    }
  }

  async update(request: FastifyRequest<{ Params: { id: string }; Body: UpdateSettlementDTO }>, reply: FastifyReply) {
    try {
      const { id } = request.params
      const dto = request.body

      const existing = await settlementRepository.findById(id)
      if (!existing) {
        return reply.status(404).send({ error: 'Settlement not found' })
      }

      if (dto.status && !['pending', 'paid', 'cancelled'].includes(dto.status)) {
        return reply.status(400).send({ error: 'status must be one of: pending, paid, cancelled' })
      }

      const settlement = await settlementRepository.update(id, dto)
      return reply.send(settlement)
    } catch (error) {
      console.error('Error in update:', error)
      return reply.status(500).send({ error: 'Failed to update settlement' })
    }
  }

  async calculate(request: FastifyRequest<{ Params: { groupId: string } }>, reply: FastifyReply) {
    try {
      const { groupId } = request.params

      // 1. Deletar settlements pendentes antigos
      await settlementRepository.deletePendingByGroup(groupId)

      // 2. Calcular novos settlements
      const settlementDTOs = await settlementRepository.calculateForGroup(groupId)

      if (settlementDTOs.length === 0) {
        return reply.send({ 
          message: 'No settlements needed - all balances are even',
          settlements: [] 
        })
      }

      // 3. Criar os novos settlements
      const settlements = await settlementRepository.createMultiple(settlementDTOs)

      return reply.send({
        message: `Created ${settlements.length} settlement(s)`,
        settlements
      })
    } catch (error) {
      console.error('Error in calculate:', error)
      return reply.status(500).send({ error: 'Failed to calculate settlements' })
    }
  }
}
