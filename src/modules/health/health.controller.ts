import { FastifyRequest, FastifyReply } from 'fastify'
import { DateTime } from 'luxon'
import { CalculateTimeBetweenDates } from '../../shared/general.js'

export class HealthController {
  async check(request: FastifyRequest, reply: FastifyReply) {
    const startTime = Date.now()

    const result = {}

    const overallResponseTime = Date.now() - startTime

    const data = {
      version: process.env.COMMIT_HASH || null,
      time: this.calculateTimeBetweenDates(),
      result_total_time: overallResponseTime,
      result_is_cache: false,
      result,
    }

    return data
  }

  private calculateTimeBetweenDates() {
    const lastDeploy = process.env.LAST_DEPLOY
      ? DateTime.fromISO(process.env.LAST_DEPLOY)
      : DateTime.now()

    return CalculateTimeBetweenDates(lastDeploy, DateTime.now())
  }
}
