import { FastifyInstance } from 'fastify'
import { ExpenseController } from './expense.controller.js'

export async function expenseRoutes(app: FastifyInstance) {
  const controller = new ExpenseController()

  // Expense CRUD
  app.get('/:id', controller.findOne.bind(controller))
  app.post('/', controller.create.bind(controller))
  app.put('/:id', controller.update.bind(controller))
  app.delete('/:id', controller.delete.bind(controller))

  // Group-related expense routes
  app.get('/group/:groupId', controller.findByGroup.bind(controller))
  app.get('/group/:groupId/balance', controller.getGroupBalance.bind(controller))
}
