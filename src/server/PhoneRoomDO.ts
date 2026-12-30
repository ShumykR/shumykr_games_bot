/** The room of the broken phone. Its drawings are stored apart from the rest, one key each. */
import type { Drawing } from '../phone/draw'
import type { PhoneClientMsg } from '../shared/phoneProtocol'
import { parsePhoneMsg } from '../shared/phoneValidate'
import { hubOf } from './env'
import type { PartyReport } from './party'
import { PartyRoomDO } from './PartyRoomDO'
import { attach, detach, PhoneRoomCore, type PhoneRoomData } from './PhoneRoomCore'

export class PhoneRoomDO extends PartyRoomDO<PhoneClientMsg, PhoneRoomCore> {
  protected parse = parsePhoneMsg

  protected fresh(code: string, now: number): PhoneRoomCore {
    return PhoneRoomCore.create(code, now)
  }

  protected unpack(stored: Map<string, unknown>): PhoneRoomCore | null {
    const data = stored.get('room') as PhoneRoomData | undefined
    return data ? PhoneRoomCore.fromJSON(attach(data, stored as Map<string, Drawing>)) : null
  }

  protected pack(room: PhoneRoomCore): Map<string, unknown> {
    const { data, drawings } = detach(room.toJSON())
    return new Map<string, unknown>([['room', data], ...drawings])
  }

  protected tell(report: PartyReport): Promise<unknown> {
    return hubOf(this.env).partyReport('phone', report)
  }
}
