/** The room of the railway. Its clock runs only during a ride: in the lobby, after the end and while nobody touches anything the room sleeps. */
import type { RailClientMsg } from '../shared/railProtocol'
import { parseRailMsg } from '../shared/railValidate'
import { TICK_MS, RailRoomCore, type RailRoomData } from './RailRoomCore'
import { hubOf } from './env'
import type { PartyReport } from './party'
import { PartyRoomDO } from './PartyRoomDO'
import { cryptoRng } from './random'

export class RailRoomDO extends PartyRoomDO<RailClientMsg, RailRoomCore> {
  private timer: ReturnType<typeof setInterval> | null = null
  protected parse = parseRailMsg

  protected fresh(code: string, now: number): RailRoomCore {
    return RailRoomCore.create(code, now)
  }

  protected unpack(stored: Map<string, unknown>): RailRoomCore | null {
    const data = stored.get('room') as RailRoomData | undefined
    return data ? RailRoomCore.fromJSON(data) : null
  }

  protected pack(room: RailRoomCore): Map<string, unknown> {
    return new Map([['room', room.toJSON()]])
  }

  protected tell(report: PartyReport): Promise<unknown> {
    return hubOf(this.env).partyReport('rail', report)
  }

  protected quick(room: RailRoomCore, seat: number, msg: RailClientMsg, now: number): boolean {
    const quick = room.hear(seat, msg, now)
    if (quick) this.settled(room) // a touch ends a rest
    return quick
  }

  protected settled(room: RailRoomCore | null): void {
    if (!room?.running) return this.stop()
    this.timer ??= setInterval(() => this.run(), TICK_MS / 2) // twice as often: a timer that is a little early must not skip a tick
  }

  private stop(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  }

  private run(): void {
    const { room } = this
    if (!room?.running) return this.stop()
    const { out, save } = room.run(Date.now(), cryptoRng)
    if (save) this.ctx.waitUntil(this.commit(out))
    else this.deliver(out)
  }
}
