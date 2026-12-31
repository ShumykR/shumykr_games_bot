/** Helpers for hibernatable WebSockets. */
import type { BearServerMsg } from '../shared/bearProtocol'
import type { CrowdServerMsg } from '../shared/crowdProtocol'
import type { KitchenServerMsg } from '../shared/kitchenProtocol'
import type { PhoneServerMsg } from '../shared/phoneProtocol'
import type { RailServerMsg } from '../shared/railProtocol'
import type { QueueMsg, ServerMsg } from '../shared/protocol'
import type { SubServerMsg } from '../shared/subProtocol'

export function send(ws: WebSocket, msg: ServerMsg | QueueMsg | PhoneServerMsg | SubServerMsg | BearServerMsg | CrowdServerMsg | RailServerMsg | KitchenServerMsg): void {
  try {
    ws.send(JSON.stringify(msg))
  } catch {
    // The socket is already gone; its close handler takes care of the rest.
  }
}

export function close(ws: WebSocket, code: number, reason: string): void {
  try {
    ws.close(code, reason)
  } catch {
    // Already closed.
  }
}

/** A 101 response whose server end is handled by the Durable Object. */
export function upgrade(ctx: DurableObjectState): { response: Response; server: WebSocket } {
  const { 0: client, 1: server } = new WebSocketPair()
  ctx.acceptWebSocket(server)
  return { response: new Response(null, { status: 101, webSocket: client }), server }
}
