// Obsidian shows its own tooltip for any element with an aria-label, so the browser's
// title tooltip that Quiet Panes's icon buttons carry would appear twice. Labels are kept for
// controls only; panes and lists go unlabelled so hovering them shows nothing.
import { iconButton as base } from './lib/dom.js';

export function iconButton(name, label, props) {
  const button = base(name, label, props);
  button.removeAttribute('title');
  return button;
}
