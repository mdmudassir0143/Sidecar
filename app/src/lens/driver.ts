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

const CALL_TIMEOUT_MS = 2000
const TIMEOUT = Symbol('timeout')

function withTimeout<T>(p: Promise<T>): Promise<T | typeof TIMEOUT> {
  return Promise.race([p, new Promise<typeof TIMEOUT>(r => setTimeout(() => r(TIMEOUT), CALL_TIMEOUT_MS))])
}

/** Applies server screens to the glasses, one SDK call chain at a time. A failed or hung call never blocks later screens. */
export class LensDriver {
  private prev: ScreenModel | null = null
  private created = false
  private queue: Promise<void> = Promise.resolve()

  constructor(private bridge: EvenAppBridge) {}

  apply(next: ScreenModel): void {
    this.queue = this.queue.then(() => this.run(next)).catch(e => {
      console.error('[lens]', e)
      this.prev = null
    })
  }

  idle(): Promise<void> {
    return this.queue
  }

  private async rebuild(next: ScreenModel): Promise<boolean> {
    const ok = await withTimeout(this.bridge.rebuildPageContainer(new RebuildPageContainer(containers(next))))
    return ok === true
  }

  private async run(next: ScreenModel): Promise<void> {
    if (next.layout === 'exit') {
      await this.bridge.shutDownPageContainer(1)
      return
    }
    const plan = planUpdate(this.prev, next)
    if (plan.op === 'none') return
    let ok = true
    if (plan.op === 'upgrade') {
      for (const t of plan.texts) {
        const r = await withTimeout(this.bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: t.id, containerName: t.name, content: t.content })))
        if (r !== true) ok = false
      }
    } else if (!this.created) {
      const r = await withTimeout(this.bridge.createStartUpPageContainer(new CreateStartUpPageContainer(containers(next))))
      this.created = true
      // A page survives a WebView reload, so create can fail with "invalid": rebuild instead.
      if (r !== 0) ok = await this.rebuild(next)
    } else {
      ok = await this.rebuild(next)
    }
    // After a failure, forget what is on screen so the next screen is sent in full.
    this.prev = ok ? next : null
  }
}
