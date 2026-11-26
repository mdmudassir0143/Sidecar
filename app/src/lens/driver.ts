import {
  CreateStartUpPageContainer,
  ListContainerProperty,
  ListItemContainerProperty,
  RebuildPageContainer,
  TextContainerProperty,
  TextContainerUpgrade,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'
import type { ListBox, ScreenModel, TextBox } from '@sidecar/shared'
import { planUpdate } from './apply'

function toText(b: TextBox) {
  return new TextContainerProperty({
    xPosition: b.x, yPosition: b.y, width: b.w, height: b.h,
    borderWidth: b.border, borderColor: b.borderColor, borderRadius: b.radius, paddingLength: b.padding,
    containerID: b.id, containerName: b.name, isEventCapture: b.capture ? 1 : 0, content: b.content,
  })
}

function toList(b: ListBox) {
  return new ListContainerProperty({
    xPosition: b.x, yPosition: b.y, width: b.w, height: b.h,
    borderWidth: b.border, borderColor: b.borderColor, borderRadius: b.radius, paddingLength: b.padding,
    containerID: b.id, containerName: b.name, isEventCapture: b.capture ? 1 : 0,
    itemContainer: new ListItemContainerProperty({ itemCount: b.items.length, itemWidth: b.w - 2 * b.padding, isItemSelectBorderEn: 1, itemName: b.items }),
  })
}

function containers(s: ScreenModel) {
  const textObject = s.boxes.filter((b): b is TextBox => b.kind === 'text').map(toText)
  const listObject = s.boxes.filter((b): b is ListBox => b.kind === 'list').map(toList)
  return { containerTotalNum: s.boxes.length, textObject, listObject }
}

/** Applies server screens to the glasses, one SDK call chain at a time. */
export class LensDriver {
  private prev: ScreenModel | null = null
  private created = false
  private queue: Promise<void> = Promise.resolve()

  constructor(private bridge: EvenAppBridge) {}

  apply(next: ScreenModel): void {
    this.queue = this.queue.then(() => this.run(next)).catch(e => console.error('[lens]', e))
  }

  private async run(next: ScreenModel): Promise<void> {
    if (next.layout === 'exit') {
      await this.bridge.shutDownPageContainer(1)
      return
    }
    const plan = planUpdate(this.prev, next)
    if (plan.op === 'none') return
    if (plan.op === 'upgrade') {
      for (const t of plan.texts) {
        await this.bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: t.id, containerName: t.name, content: t.content }))
      }
    } else if (!this.created) {
      const r = await this.bridge.createStartUpPageContainer(new CreateStartUpPageContainer(containers(next)))
      if (r !== 0) console.error('[lens] create failed', r)
      this.created = true
    } else {
      await this.bridge.rebuildPageContainer(new RebuildPageContainer(containers(next)))
    }
    this.prev = next
  }
}
