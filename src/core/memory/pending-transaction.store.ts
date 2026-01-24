import { randomUUID } from 'crypto';
import { AgentResponse } from '../agent/schema.types.js';

export interface RecipientOption {
  userId: string;
  userName: string;
}

export interface PendingTransaction {
  id: string;
  chatId: string;
  messageId: number;
  userId?: string;
  groupId?: string;
  provider: string;
  providerUserId: string;
  providerGroupId?: string;
  transaction: AgentResponse;
  createdAt: number;
  // Payment-specific fields (only set when transaction.intent === 'payment')
  recipientUserId?: string;
  recipientName?: string;
  // Ambiguous state - when we can't determine if it's expense or settlement
  isAmbiguous?: boolean;
  originalRecipientName?: string; // The name that wasn't found in the group
  // Recipient options for settlement selection (stored to use index-based callback_data)
  recipientOptions?: RecipientOption[];

  // Source tracking
  source?: 'telegram' | 'email';
  emailReplyTo?: string; // Email address to reply to if source is email
  emailSubject?: string; // Email subject for threading
}

// TTL in milliseconds (default 5 minutes)
const PENDING_TTL =
  parseInt(process.env.PENDING_TRANSACTION_TTL_MINUTES || '5', 10) * 60 * 1000;

class PendingTransactionStore {
  private pending = new Map<string, PendingTransaction>();
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.startCleanup();
  }

  /**
   * Store a pending transaction and return its ID
   */
  add(data: Omit<PendingTransaction, 'id' | 'createdAt'>): string {
    const id = randomUUID();
    const pending: PendingTransaction = {
      ...data,
      id,
      createdAt: Date.now(),
    };
    this.pending.set(id, pending);
    return id;
  }

  /**
   * Get a pending transaction by ID
   */
  get(id: string): PendingTransaction | undefined {
    const pending = this.pending.get(id);
    if (!pending) return undefined;

    // Check if expired
    if (Date.now() - pending.createdAt > PENDING_TTL) {
      this.pending.delete(id);
      return undefined;
    }

    return pending;
  }

  /**
   * Remove a pending transaction
   */
  remove(id: string): boolean {
    return this.pending.delete(id);
  }

  /**
   * Remove expired pending transactions
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [id, pending] of this.pending) {
      if (now - pending.createdAt > PENDING_TTL) {
        this.pending.delete(id);
      }
    }
  }

  /**
   * Start the cleanup interval
   */
  private startCleanup(): void {
    if (this.cleanupInterval) return;

    // Run cleanup every minute
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, 60 * 1000);
  }

  /**
   * Stop the cleanup interval (for graceful shutdown)
   */
  stopCleanup(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }
}

// Export singleton instance
export const pendingTransactionStore = new PendingTransactionStore();
