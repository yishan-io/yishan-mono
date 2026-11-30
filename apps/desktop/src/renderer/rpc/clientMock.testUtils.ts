/**
 * Completes a `@renderer/rpc/client` mock: `call` is `request` with typed arguments, so a test that
 * answers daemon methods through `request` answers the typed ones the same way.
 */
export function withTypedCall<T extends { request: unknown }>(clientMock: T): T & { call: T["request"] } {
  return { ...clientMock, call: clientMock.request };
}
