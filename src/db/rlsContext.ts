import { AsyncLocalStorage } from 'node:async_hooks';

export interface RlsRequestContext {
  firebaseUid?: string;
  userId?: number;
}

export const rlsStorage = new AsyncLocalStorage<RlsRequestContext>();

export function runWithRlsContext<T>(ctx: RlsRequestContext, fn: () => T): T {
  return rlsStorage.run(ctx, fn);
}

export function getRlsContext(): RlsRequestContext | undefined {
  return rlsStorage.getStore();
}

export function setRlsUserId(userId: number): void {
  const store = rlsStorage.getStore();
  if (store) {
    store.userId = userId;
  }
}
