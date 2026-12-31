/** The room of the crowd. Its clock runs only during a round: in the lobby and between the rounds the room sleeps. */
import type { CrowdClientMsg } from '../shared/crowdProtocol'
import { parseCrowdMsg } from '../shared/crowdValidate'
import { BEAT_MS, CrowdRoomCore, type CrowdRoomData } from './CrowdRoomCore'
import { hubOf } from './env'
import type { PartyReport } from './party'
import { PartyRoomDO } from './PartyRoomDO'
import { cryptoRng } from './random'

export class CrowdRoomDO extends PartyRoomDO<CrowdClientMsg, CrowdRoomCore> {
  private timer: ReturnType<typeof setInterval> | null = null
  protected parse = parseCrowdMsg

  protected fresh(code: string, now: number): CrowdRoomCore {
    return CrowdRoomCore.create(code, now)
  }

  protected unpack(stored: Map<string, unknown>): CrowdRoomCore | null {
    const data = stored.get('room') as CrowdRoomData | undefined
    return data ? CrowdRoomCore.fromJSON(data) : null
  }

  protected pack(room: CrowdRoomCore): Map<string, unknown> {
    return new Map([['room', room.toJSON()]])
  }

  protected tell(report: PartyReport): Promise<unknown> {
    return hubOf(this.env).partyReport('crowd', report)
  }

  protected quick(room: CrowdRoomCore, seat: number, msg: CrowdClientMsg): boolean {
    return room.hear(seat, msg, cryptoRng)
  }

  protected settled(room: CrowdRoomCore | null): void {
    if (!room?.running) return this.stop()
    this.timer ??= setInterval(() => this.run(), BEAT_MS)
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
