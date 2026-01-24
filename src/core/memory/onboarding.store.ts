/**
 * In-memory store for tracking onboarding state per group.
 * Tracks which users are awaiting email or pix_key collection.
 */

export interface PendingUserInfo {
  userId: string;
  providerId: string; // Telegram user ID
  name: string;
  username?: string;
  awaitingEmail: boolean;
  awaitingPixKey: boolean;
  pendingEmail?: string; // Email waiting for confirmation
  pendingPixKey?: string; // PIX key waiting for confirmation
  emailConfirmMessageId?: number;
  pixKeyConfirmMessageId?: number;
}

export interface GroupOnboardingState {
  groupId: string;
  chatId: string; // Telegram chat ID
  pendingUsers: Map<string, PendingUserInfo>; // keyed by userId
  lastActivity: number;
  isActive: boolean;
}

// TTL in milliseconds (default 1 hour)
const ONBOARDING_TTL =
  parseInt(process.env.ONBOARDING_TTL_MINUTES || '60', 10) * 60 * 1000;

class OnboardingStore {
  private states = new Map<string, GroupOnboardingState>();
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.startCleanup();
  }

  /**
   * Get or create onboarding state for a group
   */
  getOrCreate(groupId: string, chatId: string): GroupOnboardingState {
    let state = this.states.get(groupId);

    if (!state) {
      state = {
        groupId,
        chatId,
        pendingUsers: new Map(),
        lastActivity: Date.now(),
        isActive: true,
      };
      this.states.set(groupId, state);
      console.log(
        `[OnboardingStore] Created onboarding state for group ${groupId}`,
      );
    } else {
      state.lastActivity = Date.now();
    }

    return state;
  }

  /**
   * Get onboarding state for a group
   */
  get(groupId: string): GroupOnboardingState | undefined {
    const state = this.states.get(groupId);
    if (state) {
      state.lastActivity = Date.now();
    }
    return state;
  }

  /**
   * Check if a group has active onboarding
   */
  hasActiveOnboarding(groupId: string): boolean {
    const state = this.states.get(groupId);
    return state?.isActive ?? false;
  }

  /**
   * Add a user to the onboarding queue
   */
  addPendingUser(groupId: string, user: PendingUserInfo): void {
    const state = this.states.get(groupId);
    if (!state) return;

    if (!state.pendingUsers.has(user.userId)) {
      state.pendingUsers.set(user.userId, user);
      state.lastActivity = Date.now();
      console.log(
        `[OnboardingStore] Added pending user ${user.name} (${user.userId}) to group ${groupId}`,
      );
    }
  }

  /**
   * Get pending user info
   */
  getPendingUser(groupId: string, userId: string): PendingUserInfo | undefined {
    const state = this.states.get(groupId);
    return state?.pendingUsers.get(userId);
  }

  /**
   * Update pending user info
   */
  updatePendingUser(
    groupId: string,
    userId: string,
    updates: Partial<PendingUserInfo>,
  ): void {
    const state = this.states.get(groupId);
    if (!state) return;

    const user = state.pendingUsers.get(userId);
    if (user) {
      Object.assign(user, updates);
      state.lastActivity = Date.now();
    }
  }

  /**
   * Remove a user from pending (onboarding complete for this user)
   */
  removePendingUser(groupId: string, userId: string): void {
    const state = this.states.get(groupId);
    if (state) {
      state.pendingUsers.delete(userId);
      state.lastActivity = Date.now();
      console.log(
        `[OnboardingStore] Removed pending user ${userId} from group ${groupId}`,
      );
    }
  }

  /**
   * Get all pending users in a group
   */
  getPendingUsers(groupId: string): PendingUserInfo[] {
    const state = this.states.get(groupId);
    if (!state) return [];
    return Array.from(state.pendingUsers.values());
  }

  /**
   * Get users that are actively awaiting a response (email or pix_key)
   */
  getUsersAwaitingResponse(groupId: string): PendingUserInfo[] {
    const state = this.states.get(groupId);
    if (!state) return [];
    return Array.from(state.pendingUsers.values()).filter(
      (u) => u.awaitingEmail || u.awaitingPixKey,
    );
  }

  /**
   * Complete onboarding for a group
   */
  completeOnboarding(groupId: string): void {
    const state = this.states.get(groupId);
    if (state) {
      state.isActive = false;
      console.log(
        `[OnboardingStore] Completed onboarding for group ${groupId}`,
      );
    }
  }

  /**
   * Remove onboarding state for a group
   */
  remove(groupId: string): void {
    this.states.delete(groupId);
  }

  /**
   * Cleanup expired states
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [groupId, state] of this.states) {
      if (now - state.lastActivity > ONBOARDING_TTL) {
        this.states.delete(groupId);
        console.log(
          `[OnboardingStore] Cleaned up expired onboarding for group ${groupId}`,
        );
      }
    }
  }

  private startCleanup(): void {
    if (this.cleanupInterval) return;

    // Run cleanup every 10 minutes
    this.cleanupInterval = setInterval(
      () => {
        this.cleanup();
      },
      10 * 60 * 1000,
    );
  }

  stopCleanup(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }
}

export const onboardingStore = new OnboardingStore();
