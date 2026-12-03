// 统一线性图标：内联 SVG，尺寸跟随字号（1em），颜色跟随 currentColor

function wrap(body) {
  return `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const ICONS = {
  basketball: wrap(
    '<circle cx="12" cy="12" r="8.3"/>' +
    '<path d="M12 3.7v16.6M3.7 12h16.6"/>' +
    '<path d="M6 6c3 2.2 3 9.8 0 12M18 6c-3 2.2-3 9.8 0 12"/>'
  ),
  football: wrap(
    '<circle cx="12" cy="12" r="8.3"/>' +
    '<path d="M12 7.8l3.3 2.4-1.3 3.9h-4l-1.3-3.9z"/>' +
    '<path d="M12 3.7v4.1M19.7 9.4l-4.4.8M17.6 18.6l-2.6-3.2M6.4 18.6l2.6-3.2M4.3 9.4l4.4.8"/>'
  ),
  badminton: wrap(
    '<ellipse cx="9.7" cy="8.9" rx="4.2" ry="5.3" transform="rotate(-32 9.7 8.9)"/>' +
    '<path d="M13.1 12.4l5.5 5.5M16.8 17.9l1.8-1.8"/>' +
    '<path d="M8.3 6l2.6 5.5M11.2 4.8l1.7 6.1"/>'
  ),
  trophy: wrap(
    '<path d="M8 4.6h8v4.1a4 4 0 0 1-8 0z"/>' +
    '<path d="M8 5.3H5.5a2.4 2.4 0 0 0 2.6 3.8M16 5.3h2.5a2.4 2.4 0 0 1-2.6 3.8"/>' +
    '<path d="M12 12.7v4M9.2 20.2h5.6M10.4 16.7h3.2"/>'
  ),
  medal: wrap(
    '<circle cx="12" cy="14.6" r="5.1"/>' +
    '<path d="M9.2 3.7l1.7 5M14.8 3.7l-1.7 5"/>' +
    '<path d="M12 12.5l.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3z"/>'
  ),
  bolt: wrap('<path d="M13.3 3.6L6.7 13h4.2l-.6 7.4 6.6-9.4h-4.2z"/>'),
  target: wrap(
    '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="4.5"/>' +
    '<circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>'
  ),
  clipboard: wrap(
    '<rect x="5.4" y="5" width="13.2" height="15" rx="2.2"/>' +
    '<path d="M9.2 5V3.8h5.6V5"/><path d="M8.8 10.2h6.4M8.8 13.6h6.4M8.8 17h4.2"/>'
  ),
  signal: wrap(
    '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="4.4"/>' +
    '<path d="M12 12l4.6-4.6"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>'
  ),
  check: wrap('<path d="M5 12.6l4.6 4.4L19 7.4"/>'),
  lock: wrap(
    '<rect x="5.6" y="10.5" width="12.8" height="9.1" rx="2"/>' +
    '<path d="M8.6 10.5V7.9a3.4 3.4 0 0 1 6.8 0v2.6"/>'
  ),
  flame: wrap(
    '<path d="M12 3.8c.6 2.6 3.9 4.1 3.9 7.5a3.9 3.9 0 1 1-7.8 0c0-1.6.7-2.6 1.6-3.5.4 1 .9 1.6 1.5 1.9-.1-2 .3-4 .8-5.9z"/>'
  ),
  dumbbell: wrap('<path d="M4.6 9.2v5.6M7 7.6v8.8M17 7.6v8.8M19.4 9.2v5.6M7 12h10"/>'),
  whistle: wrap(
    '<circle cx="9" cy="14.2" r="4.2"/><path d="M13.2 12.2h6.6v2.2h-6.3"/>' +
    '<path d="M6.2 10.6L8 8.4"/>'
  ),
  user: wrap(
    '<circle cx="12" cy="8.2" r="3.6"/>' +
    '<path d="M4.8 19.8c.9-3.4 3.7-5.2 7.2-5.2s6.3 1.8 7.2 5.2"/>'
  )
};

const EMOJI_MAP = {
  '🏀': 'basketball',
  '⚽': 'football',
  '🏸': 'badminton',
  '🏆': 'trophy',
  '🏅': 'medal',
  '🎯': 'target',
  '🔥': 'flame',
  '💪': 'dumbbell'
};

/** 把旧的 emoji 图标映射成线性 SVG；未知的返回奖杯 */
export function iconFor(emoji) {
  return ICONS[EMOJI_MAP[emoji] || 'trophy'];
}
