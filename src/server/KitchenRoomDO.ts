/** The room of the broken kitchen. It sleeps while the cooks cook: only their messages and an alarm wake it. */
import type { KitchenClientMsg } from '../shared/kitchenProtocol'
import { parseKitchenMsg } from '../shared/kitchenValidate'
import { hubOf } from './env'
import { KitchenRoomCore, type KitchenRoomData } from './KitchenRoomCore'
import type { PartyReport } from './party'
import { PartyRoomDO } from './PartyRoomDO'

export class KitchenRoomDO extends PartyRoomDO<KitchenClientMsg, KitchenRoomCore> {
  protected parse = parseKitchenMsg

  protected fresh(code: string, now: number): KitchenRoomCore {
    return KitchenRoomCore.create(code, now)
  }

  protected unpack(stored: Map<string, unknown>): KitchenRoomCore | null {
    const data = stored.get('room') as KitchenRoomData | undefined
    return data ? KitchenRoomCore.fromJSON(data) : null
  }

  protected pack(room: KitchenRoomCore): Map<string, unknown> {
    return new Map([['room', room.toJSON()]])
  }

  protected tell(report: PartyReport): Promise<unknown> {
    return hubOf(this.env).partyReport('kitchen', report)
  }
}
