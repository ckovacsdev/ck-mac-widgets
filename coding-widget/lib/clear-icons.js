// Moves desktop icons out from under the dashboard, to the nearest free space.
//
//   osascript -l JavaScript clear-icons.js LEFT TOP WIDTH HEIGHT
//
// The numbers are the dashboard's place on the main screen, in points. Only icon
// positions change, never the files. Finder reports the center of each icon.

// Finder's grid: a cell is 112 points for icons up to 64, with room for the label below.
function cellAround({ x, y }, pitch) {
  return { left: x - pitch / 2, top: y - pitch / 2 + 16, right: x + pitch / 2, bottom: y + pitch / 2 + 16 };
}

// The icon and its label, a little smaller than the cell, so neighbors are left alone.
function visiblePart(point, pitch) {
  const cell = cellAround(point, pitch);
  return { left: cell.left + 16, top: cell.top + 8, right: cell.right - 16, bottom: cell.bottom - 16 };
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

// Returns [{ index, x, y }] for the icons that need to move.
function plan(icons, dashboard, otherWidgets, screen, pitch) {
  const taken = icons.map(({ x, y }) => ({ x, y }));
  const cells = [];
  for (let x = screen.right - 10 - pitch / 2; x - pitch / 2 >= screen.left; x -= pitch) {
    for (let y = screen.top + pitch / 2 - 16; y + pitch / 2 + 16 <= screen.bottom; y += pitch) cells.push({ x, y });
  }
  const clear = cells.filter((c) => ![dashboard, ...otherWidgets].some((r) => overlaps(cellAround(c, pitch), r)));
  const moves = [];
  icons.forEach((icon, index) => {
    if (!overlaps(visiblePart(icon, pitch), dashboard)) return;
    const distance = (c) => Math.hypot(c.x - icon.x, c.y - icon.y);
    const free = clear
      .filter((c) => !taken.some((t) => Math.abs(t.x - c.x) < pitch - 8 && Math.abs(t.y - c.y) < pitch - 8))
      .sort((a, b) => distance(a) - distance(b))[0];
    if (!free) return; // The desktop is full, so leave this icon where it is.
    taken[index] = free;
    moves.push({ index, x: Math.round(free.x), y: Math.round(free.y) });
  });
  return moves;
}

function run(argv) {
  const [left, top, width, height] = argv.map(Number);
  if (argv.length !== 4 || ![left, top, width, height].every(Number.isFinite)) return "bad arguments";
  ObjC.import("CoreGraphics");
  // Someone may be dragging an icon right now.
  if ($.CGEventSourceButtonState(0, 0)) return "busy";
  const finder = Application("Finder");
  try {
    const options = finder.desktop.window.iconViewOptions;
    // With sorting on, Finder places the icons itself.
    if (!/^(not arranged|snap to grid)$/.test(options.arrangement())) return "arranged";
    const items = finder.desktop.items;
    const names = items.name();
    const icons = items.desktopPosition();
    if (names.length !== icons.length) return "busy";
    const pitch = Math.max(112, options.iconSize() + 48);
    const windows = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1, 0)));
    const appleWidgets = windows
      .filter((w) => w.kCGWindowOwnerName === "Notification Center" && w.kCGWindowLayer < 0)
      .map(({ kCGWindowBounds: b }) => ({ left: b.X, top: b.Y, right: b.X + b.Width, bottom: b.Y + b.Height }));
    ObjC.import("AppKit");
    const frame = $.NSScreen.screens.objectAtIndex(0).frame.size;
    const visible = $.NSScreen.screens.objectAtIndex(0).visibleFrame;
    const screen = {
      left: visible.origin.x,
      right: visible.origin.x + visible.size.width,
      top: frame.height - visible.origin.y - visible.size.height,
      bottom: frame.height - visible.origin.y,
    };
    const dashboard = { left, top, right: left + width, bottom: top + height };
    const moves = plan(icons, dashboard, appleWidgets, screen, pitch);
    moves.forEach(({ index, x, y }) => {
      items.byName(names[index]).desktopPosition = { x, y };
    });
    return `moved ${moves.length}`;
  } catch (error) {
    return error.errorNumber === -1743 ? "denied" : `failed: ${error.message}`;
  }
}
