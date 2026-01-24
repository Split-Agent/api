import { IncomingMessage, Provider } from './message.types.js'

type AdapterFn = (payload: unknown) => IncomingMessage | null

const adapters = new Map<Provider, AdapterFn>()

export function registerAdapter(provider: Provider, adapter: AdapterFn) {
  adapters.set(provider, adapter)
}

export function parseMessage(provider: Provider, payload: unknown): IncomingMessage | null {
  const adapter = adapters.get(provider)
  if (!adapter) return null
  return adapter(payload)
}
