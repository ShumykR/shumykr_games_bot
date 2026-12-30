/** The room of the bear. Unlike the other rooms it has a clock of its own, which runs only during a ride. */
import type { BearClientMsg } from '../shared/bearProtocol'
import { parseBearMsg } from '../shared/bearValidate'
import { BearRoomCore, TICK_MS, type BearRoomData } from './BearRoomCore'
import { hubOf } from './env'
import type { PartyReport } from './party'
import { PartyRoomDO } from './PartyRoomDO'

export class BearRoomDO extends PartyRoomDO<BearClientMsg, BearRoomCore> {
  private timer: ReturnType<typeof setInterval> | null = null
  protected parse = parseBearMsg

  protected fresh(code: string, now: number): BearRoomCore {
    return BearRoomCore.create(code, now)
  }

  protected unpack(stored: Map<string, unknown>): BearRoomCore | null {
    const data = stored.get('room') as BearRoomData | undefined
    return data ? BearRoomCore.fromJSON(data) : null
  }

  protected pack(room: BearRoomCore): Map<string, unknown> {
    return new Map([['room', room.toJSON()]])
  }

  protected tell(report: PartyReport): Promise<unknown> {
    return hubOf(this.env).partyReport('bear', report)
  }

  protected quick(room: BearRoomCore, seat: number, msg: BearClientMsg, now: number): boolean {
    const quick = room.hear(seat, msg, now)
    if (quick) this.settled(room) // a touch ends a rest
    return quick
  }

  protected settled(room: BearRoomCore | null): void {
    if (!room?.running) return this.stop()
    this.timer ??= setInterval(() => this.run(), TICK_MS)
  }

  private stop(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  }

  private run(): void {
    const { room } = this
    if (!room?.running) return this.stop()
    const { out, save } = room.run(Date.now())
    if (save) this.ctx.waitUntil(this.commit(out))
    else this.deliver(out)
  }
}
