import { BaseMessage, HumanMessage, AIMessage } from '@langchain/core/messages'

interface Session {
  chatId: string
  messages: BaseMessage[]
  lastActivity: number
}

// TTL in milliseconds (default 30 minutes)
const SESSION_TTL = (parseInt(process.env.SESSION_TTL_MINUTES || '30', 10)) * 60 * 1000

class SessionStore {
  private sessions = new Map<string, Session>()
  private cleanupInterval: ReturnType<typeof setInterval> | null = null

  constructor() {
    // Start cleanup interval
    this.startCleanup()
  }

  /**
   * Get or create a session for a chat
   */
  getSession(chatId: string): Session {
    let session = this.sessions.get(chatId)

    if (!session) {
      session = {
        chatId,
        messages: [],
        lastActivity: Date.now()
      }
      this.sessions.set(chatId, session)
    } else {
      session.lastActivity = Date.now()
    }

    return session
  }

  /**
   * Get conversation history for a chat
   */
  getHistory(chatId: string): BaseMessage[] {
    const session = this.getSession(chatId)
    return [...session.messages]
  }

  /**
   * Add a human message to the session
   */
  addHumanMessage(chatId: string, content: string): void {
    const session = this.getSession(chatId)
    session.messages.push(new HumanMessage(content))
    session.lastActivity = Date.now()
  }

  /**
   * Add an AI message to the session
   */
  addAIMessage(chatId: string, content: string): void {
    const session = this.getSession(chatId)
    session.messages.push(new AIMessage(content))
    session.lastActivity = Date.now()
  }

  /**
   * Clear a specific session
   */
  clearSession(chatId: string): void {
    this.sessions.delete(chatId)
  }

  /**
   * Clear all sessions
   */
  clearAll(): void {
    this.sessions.clear()
  }

  /**
   * Remove expired sessions
   */
  private cleanup(): void {
    const now = Date.now()
    for (const [chatId, session] of this.sessions) {
      if (now - session.lastActivity > SESSION_TTL) {
        this.sessions.delete(chatId)
      }
    }
  }

  /**
   * Start the cleanup interval
   */
  private startCleanup(): void {
    if (this.cleanupInterval) return

    // Run cleanup every 5 minutes
    this.cleanupInterval = setInterval(() => {
      this.cleanup()
    }, 5 * 60 * 1000)
  }

  /**
   * Stop the cleanup interval (for graceful shutdown)
   */
  stopCleanup(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval)
      this.cleanupInterval = null
    }
  }
}

// Export singleton instance
export const sessionStore = new SessionStore()
