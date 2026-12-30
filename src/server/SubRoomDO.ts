/** The room of the submarines. */
import type { SubClientMsg } from '../shared/subProtocol'
import { parseSubMsg } from '../shared/subValidate'
import { hubOf } from './env'
import type { PartyReport } from './party'
import { PartyRoomDO } from './PartyRoomDO'
import { SubRoomCore, type SubRoomData } from './SubRoomCore'

export class SubRoomDO extends PartyRoomDO<SubClientMsg, SubRoomCore> {
  protected parse = parseSubMsg

  protected fresh(code: string, now: number): SubRoomCore {
    return SubRoomCore.create(code, now)
  }

  protected unpack(stored: Map<string, unknown>): SubRoomCore | null {
    const data = stored.get('room') as SubRoomData | undefined
    return data ? SubRoomCore.fromJSON(data) : null
  }

  protected pack(room: SubRoomCore): Map<string, unknown> {
    return new Map([['room', room.toJSON()]])
  }

  protected tell(report: PartyReport): Promise<unknown> {
    return hubOf(this.env).partyReport('sub', report)
  }
}
