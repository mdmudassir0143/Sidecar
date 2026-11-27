import { renderScreen } from '@sidecar/shared'
import { createLens } from '../companion/mirror'
import { createPov } from '../pov/pov'
import { frames, type Frame } from './fixtures'
import '@fontsource/libre-caslon-display/400.css'
import '@fontsource/libre-caslon-text/400.css'
import '@fontsource/libre-caslon-text/400-italic.css'
import '@fontsource/instrument-sans/400.css'
import '@fontsource/instrument-sans/500.css'
import '../lens-only.css'
import './story.css'

// The lens and the view through the glasses are drawn by the same renderScreen the G2 uses.
const screen = (f: Frame) => renderScreen(f.view, f.ctx)

document.querySelectorAll<HTMLElement>('[data-pov]').forEach(slot => {
  const pov = createPov('Wearing the glasses on an evening street: both lenses show a rule that fired')
  slot.append(pov.el)
  pov.show(screen(frames[slot.dataset.pov as keyof typeof frames]))
})

document.querySelectorAll<HTMLElement>('[data-lens]').forEach(slot => {
  const lens = createLens()
  slot.append(lens.frame)
  lens.show(screen(frames[slot.dataset.lens as keyof typeof frames]))
})
