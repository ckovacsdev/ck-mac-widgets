import { css, run } from "uebersicht";

// Size and starting position of the dashboard, in screen points. Dragging and
// resizing it are remembered in Übersicht's local storage.
const TOP = 40;
const WIDTH = 860;
const MIN_SCALE = 0.5;
const MAX_SCALE = 2.5;
// Measured from Apple's desktop widgets, in screen points. These stay the same at any
// dashboard scale. Apple's widgets start 16 points in and repeat every 180.
const NATIVE_RADIUS = 26.5;
const NATIVE_GAP = 16;
const NATIVE_GRID = 180;
const CLAUDE_HEIGHT = 178;
const SNAP_DISTANCE = 12;
const STORAGE_KEY = "coding-widget-layout";
const SETTINGS_KEY = "coding-widget-settings";

// Colors are CSS variables, so changing the settings recolors everything at once.
const COLORS = {
  ink: "var(--ink)",
  muted: "var(--muted)",
  accent: "var(--accent)",
  warning: "var(--warning)",
  critical: "#dc3c3d",
  // No activity, then low to high.
  levels: ["var(--empty)", "var(--level-1)", "var(--level-2)", "var(--level-3)", "var(--level-4)"],
};

const MODES = {
  Light: {
    "--ink": "#191919",
    "--muted": "#5f5f5f",
    "--panel": "rgba(255, 255, 255, 0.9)",
    "--raised": "#fafafa",
    "--line": "rgba(0, 0, 0, 0.14)",
    "--empty": "rgba(0, 0, 0, 0.07)",
    "--warning": "#a86400",
  },
  Dark: {
    "--ink": "#efefef",
    "--muted": "#a6a6a6",
    "--panel": "rgba(25, 25, 25, 0.88)",
    "--raised": "#303030",
    "--line": "rgba(255, 255, 255, 0.16)",
    "--empty": "rgba(255, 255, 255, 0.07)",
    "--warning": "#fbb315",
  },
};

// For each mode: the accent for bars, then the chart's four shades from low to high.
// The shades are checked for even steps and for contrast against the panel.
const ACCENTS = {
  Blue: {
    swatch: "#0a84ff",
    dark: ["#338ced", "#0f4a96", "#2370cd", "#519ced", "#b6d5f8"],
    light: ["#1a73d5", "#80b4f6", "#4a93ed", "#106dce", "#014182"],
  },
  Purple: {
    swatch: "#bf5af2",
    dark: ["#ae6dee", "#673594", "#8f4ecc", "#b47cef", "#dec3ff"],
    light: ["#8f4ecc", "#c39cf0", "#ab72e5", "#8947c5", "#562281"],
  },
  Pink: {
    swatch: "#ff4f9a",
    dark: ["#e65598", "#8d2057", "#c3337a", "#e967a1", "#febbd4"],
    light: ["#c3337a", "#ee8fb5", "#df5e97", "#bc2b74", "#7a0546"],
  },
  Red: {
    swatch: "#ff453a",
    dark: ["#f05653", "#942023", "#cc3336", "#f36963", "#febfb9"],
    light: ["#cc3336", "#f69189", "#e85f5a", "#c52b30", "#800312"],
  },
  Orange: {
    swatch: "#ff9f0a",
    dark: ["#dc701c", "#813d02", "#b45700", "#e07e3c", "#f8c4a6"],
    light: ["#b45700", "#e69e72", "#d57532", "#ab5202", "#693002"],
  },
  Yellow: {
    swatch: "#ffd60a",
    dark: ["#b48c05", "#674f00", "#906f02", "#bc962c", "#e2cfa2"],
    light: ["#906f02", "#c9ae6c", "#b28d1f", "#896a01", "#533f03"],
  },
  Green: {
    swatch: "#30d158",
    dark: ["#3fab54", "#066422", "#138c35", "#56b364", "#b3deb6"],
    light: ["#138c35", "#84c38a", "#4ca95b", "#01862f", "#01511a"],
  },
  Graphite: {
    swatch: "#8e8e93",
    dark: ["#8e929a", "#4f5358", "#70757c", "#979ca2", "#cfd1d5"],
    light: ["#70757c", "#aeb1b6", "#8e9299", "#6b6f76", "#3f4348"],
  },
};

const themeVariables = ({ mode, accent }) => {
  const [main, ...levels] = ACCENTS[accent][mode.toLowerCase()];
  return {
    ...MODES[mode],
    "--accent": main,
    "--track": `${main}38`,
    // The darker accent keeps white menu text readable in both modes.
    "--highlight": ACCENTS[accent].light[0],
    ...Object.assign({}, ...levels.map((color, i) => ({ [`--level-${i + 1}`]: color }))),
  };
};

// The boxes in the dashboard, in their usual order, with the data and width of each.
const BOXES = {
  leetcode: { name: "LeetCode", sources: ["leetcode"], width: "half" },
  claude: { name: "Claude Usage", sources: ["claude"], width: "half" },
  contributions: { name: "Contributions", sources: ["github", "gitlab"], width: "full" },
  // Servers change often, so watchServers looks for them separately.
  servers: { name: "Dev Servers", sources: [], width: "full" },
};

export const refreshFrequency = 60 * 1000;
const SERVERS_EVERY = 5 * 1000;

const loadLayout = () => {
  try {
    const { x, y, scale } = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return [x, y, scale].every(Number.isFinite) ? { x, y, scale } : null;
  } catch (e) {
    return null;
  }
};

const loadSettings = () => {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
  } catch (e) {
    // Unreadable settings fall back to the defaults.
  }
  const { mode, accent, closed, widths, order } = saved || {};
  const known = (options, name) => Object.prototype.hasOwnProperty.call(options, name);
  return {
    mode: known(MODES, mode) ? mode : "Dark",
    accent: known(ACCENTS, accent) ? accent : "Blue",
    closed: Array.isArray(closed) ? Object.keys(BOXES).filter((box) => closed.includes(box)) : [],
    // Any box missing from the saved order goes last.
    order: Array.from(new Set((Array.isArray(order) ? order : []).filter((box) => known(BOXES, box)).concat(Object.keys(BOXES)))),
    // Only the widths someone picked, as { box: "full" or "half" }.
    widths: Object.assign({}, ...Object.keys(BOXES)
      .filter((box) => widths && ["full", "half"].includes(widths[box]))
      .map((box) => ({ [box]: widths[box] }))),
  };
};

let currentSettings = loadSettings();

// Fetches data for the open boxes only, so a closed box makes no requests.
export const command = () => {
  const open = Object.keys(BOXES).filter((box) => !currentSettings.closed.includes(box));
  const sources = [].concat(...open.map((box) => BOXES[box].sources));
  if (sources.length === 0) return "{}";
  return run(`/usr/bin/python3 coding-widget/lib/fetch.py ${sources.join(" ")}`);
};

const saveSettings = (change, dispatch) => {
  const reopened = change.closed && currentSettings.closed.some((box) => !change.closed.includes(box));
  currentSettings = { ...currentSettings, ...change };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(currentSettings));
  } catch (e) {
    // Storage is unavailable; the choice still applies until the next reload.
  }
  dispatch({ type: "SETTINGS", settings: currentSettings });
  // Load a reopened box now instead of at the next refresh.
  if (reopened && !currentSettings.closed.includes("servers")) refreshServers(dispatch);
  if (reopened) {
    Promise.resolve(command())
      .then((output) => dispatch({ type: "UB/COMMAND_RAN", output }))
      .catch((error) => dispatch({ type: "UB/COMMAND_RAN", error }));
  }
};

const setClosed = (box, closed, dispatch) =>
  saveSettings({ closed: currentSettings.closed.filter((b) => b !== box).concat(closed ? box : []) }, dispatch);

const setWidth = (box, width, dispatch) =>
  saveSettings({ widths: { ...currentSettings.widths, [box]: width } }, dispatch);

const isHalf = ({ widths }, box) => (widths[box] || BOXES[box].width) === "half";

// Arranges the open boxes, in order, in rows of one full box or up to two halves. A half box
// alone in its row fills it, unless half was picked for it.
const arrange = (settings) => {
  const rows = [];
  settings.order.filter((box) => !settings.closed.includes(box)).forEach((box) => {
    const half = isHalf(settings, box);
    const last = rows[rows.length - 1];
    if (half && last && last.length === 1 && last[0].half) last.push({ box, half });
    else rows.push([{ box, half }]);
  });
  return rows.map((row) => (row.length === 1 && !settings.widths[row[0].box] ? [{ ...row[0], half: false }] : row));
};

// The order after dropping a box on another one: it takes that spot, and the rest move over.
const reorder = (settings, box, target) => {
  const rows = arrange(settings).map((row) => row.map((item) => item.box));
  const open = [].concat(...rows);
  const later = open.indexOf(target) > open.indexOf(box);
  const row = rows.find((boxes) => boxes.includes(target));
  // A full box goes past the whole row, so it does not split up a pair.
  const spot = isHalf(settings, box) ? target : row[later ? row.length - 1 : 0];
  const moved = open.filter((other) => other !== box);
  moved.splice(moved.indexOf(spot) + (later ? 1 : 0), 0, box);
  // Closed boxes keep their place in the order.
  return settings.order.map((other) => (settings.closed.includes(other) ? other : moved.shift()));
};

const isLoneHalf = (row) => Boolean(row) && row.length === 1 && row[0].half;
// With only single halves, the whole dashboard is half as wide.
const isNarrow = (rows) => rows.length > 0 && rows.every(isLoneHalf);

// A null layout means the default: full size, centered near the top.
export const initialState = {
  sources: null,
  servers: null,
  // The projects in the servers box that show all their servers.
  expanded: [],
  failure: null,
  notice: null,
  layout: loadLayout(),
  covered: false,
  settings: currentSettings,
  // The box being dragged to a new place, if any.
  moving: null,
  // Either { type: "settings" } or { type: "box", box, x, y } while a menu is open.
  menu: null,
};

export const updateState = (event, previous) => {
  if (event.type === "QUIT_FAILED") return { ...previous, failure: "Could not quit Übersicht" };
  if (event.type === "FINDER_DENIED") {
    return { ...previous, notice: "To keep icons clear, allow Übersicht to control Finder in Privacy & Security > Automation" };
  }
  if (event.type === "MISSION_CONTROL") return { ...previous, covered: event.open, menu: null };
  if (event.type === "MENU") return { ...previous, menu: event.menu };
  if (event.type === "SETTINGS") {
    // The settings menu stays open for more changes; the right-click menu is done after one.
    const { menu } = previous;
    return { ...previous, settings: event.settings, menu: menu && menu.type === "settings" ? menu : null };
  }
  if (event.type === "SERVERS") return { ...previous, servers: { ...previous.servers, ...event.servers } };
  if (event.type === "EXPAND") {
    const others = previous.expanded.filter((id) => id !== event.id);
    return { ...previous, expanded: others.length < previous.expanded.length ? others : others.concat(event.id) };
  }
  if (event.type === "MOVING") return { ...previous, moving: event.box, menu: null };
  if (event.type === "LAYOUT") return { ...previous, layout: event.layout };
  try {
    return { ...previous, sources: { ...previous.sources, ...JSON.parse(event.output) }, failure: null };
  } catch (e) {
    return { ...previous, failure: String(event.error || "The data script failed") };
  }
};

export const className = `
  top: 0;
  left: 0;
  font: 13px/1.4 -apple-system, BlinkMacSystemFont, sans-serif;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
  user-select: none;
  -webkit-user-select: none;
`;

const dashboard = css`
  position: absolute;
  width: ${WIDTH}px;
  color: ${COLORS.ink};
  transform-origin: 0 0;
  cursor: grab;
  transition: opacity 0.12s;
  &:active { cursor: grabbing; }
`;
const resizeHandle = css`
  position: absolute;
  right: 0;
  bottom: 0;
  width: calc(22px / var(--scale));
  height: calc(22px / var(--scale));
  cursor: nwse-resize;
  /* An arc that follows the rounded corner. */
  &::after {
    content: "";
    position: absolute;
    right: calc(3px / var(--scale));
    bottom: calc(3px / var(--scale));
    width: calc(${NATIVE_RADIUS - 3}px / var(--scale));
    height: calc(${NATIVE_RADIUS - 3}px / var(--scale));
    box-sizing: border-box;
    border: solid transparent;
    border-width: calc(2px / var(--scale));
    border-bottom-color: ${COLORS.muted};
    border-right-color: ${COLORS.muted};
    border-radius: 50%;
    clip-path: inset(50% 0 0 50%);
    opacity: 0.7;
  }
  &:hover::after { opacity: 1; }
`;
const grid = css`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: calc(${NATIVE_GAP}px / var(--scale));
`;
const panel = css`
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 18px 20px 14px;
  border-radius: calc(${NATIVE_RADIUS}px / var(--scale));
  background: var(--panel);
  -webkit-backdrop-filter: blur(20px);
  &:hover > [data-grip] { opacity: 0.7; }
  & > [data-grip]:hover { opacity: 1; }
`;
const movingPanel = css`box-shadow: inset 0 0 0 2px ${COLORS.accent}; & > [data-grip] { opacity: 1; }`;
// In the margin left of the heading, so showing it moves nothing.
const grip = css`
  position: absolute;
  top: 14px;
  left: 2px;
  width: 17px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: ${COLORS.muted};
  opacity: 0;
  transition: opacity 0.12s;
  cursor: grab;
  &:active { cursor: grabbing; }
`;
const wide = css`grid-column: 1 / -1;`;
// Where a single half box ends, measured from the right edge of the dashboard.
const HALF_INSET = `(50% + ${NATIVE_GAP / 2}px / var(--scale))`;
const heading = css`
  display: flex;
  justify-content: space-between;
  margin-bottom: 14px;
  font-size: 14px;
  font-weight: 600;
`;
const cornerButtons = css`position: absolute; z-index: 3; top: 12px; right: 12px; display: flex; gap: 2px;`;
const cornerButton = css`
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: ${COLORS.muted};
  font-size: 18px;
  line-height: 26px;
  cursor: pointer;
  & svg { display: block; margin: auto; }
  &:hover, &:focus-visible, &[aria-expanded="true"] { background: var(--line); color: ${COLORS.ink}; }
`;
// Appears under the × on hover, at the same readable size at any dashboard scale.
const quitButton = css`
  position: relative;
  & > span { display: none; }
  &:hover > span, &:focus-visible > span {
    display: block;
    position: absolute;
    top: calc(100% + 6px / var(--scale));
    right: 0;
    padding: calc(5px / var(--scale)) calc(9px / var(--scale));
    border-radius: calc(6px / var(--scale));
    background: var(--raised);
    box-shadow: 0 0 0 0.5px var(--line), 0 3px 10px rgba(0, 0, 0, 0.25);
    color: ${COLORS.ink};
    font-family: -apple-system, BlinkMacSystemFont, sans-serif;
    font-size: calc(11px / var(--scale));
    line-height: 1.4;
    white-space: nowrap;
    pointer-events: none;
  }
`;
// Übersicht ignores clicks that miss every widget. While a menu is open, this invisible
// sheet covers the screen behind the boxes, so a click on the desktop closes the menu.
const backdrop = css`position: absolute; z-index: -1; cursor: default;`;
// Sized and spaced like a macOS menu.
const MENU_WIDTH = 208;
const menu = css`
  position: absolute;
  z-index: 2;
  width: ${MENU_WIDTH}px;
  box-sizing: border-box;
  padding: 5px;
  border-radius: 10px;
  background: var(--raised);
  box-shadow: 0 0 0 0.5px var(--line), 0 10px 30px rgba(0, 0, 0, 0.35);
  font-size: 13px;
  cursor: default;
`;
const menuTitle = css`padding: 3px 9px 2px; font-size: 11px; font-weight: 600; color: ${COLORS.muted};`;
const menuLine = css`height: 1px; margin: 5px 9px; background: var(--line);`;
const menuItem = css`
  display: flex;
  align-items: center;
  width: 100%;
  height: 22px;
  padding: 0 9px 0 5px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font: inherit;
  outline: 0;
  & > span { width: 18px; text-align: center; }
  &:hover, &:focus-visible { background: var(--highlight); color: #fff; }
`;
const swatches = css`display: flex; justify-content: space-between; padding: 4px 9px 6px;`;
const swatchButton = css`
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.25);
  color: #fff;
  outline: 0;
  & svg { display: block; margin: auto; filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.7)); }
  &:hover, &:focus-visible { box-shadow: 0 0 0 2px var(--raised), 0 0 0 3.5px ${COLORS.muted}; }
`;
const body = css`flex: 1;`;
const muted = css`color: ${COLORS.muted}; font-weight: 400;`;
const footer = css`
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin-top: 14px;
  font-size: 11px;
  color: ${COLORS.muted};
`;
const problem = css`color: ${COLORS.warning};`;
const row = css`margin-bottom: 12px;`;
const rowText = css`display: flex; justify-content: space-between; margin-bottom: 5px;`;
const track = css`height: 6px; border-radius: 3px; background: var(--track); overflow: hidden;`;
const leetcodeBody = css`display: flex; align-items: center; gap: 28px; flex: 1;`;
const hero = css`font-size: 48px; font-weight: 600; line-height: 1;`;
const breakdown = css`flex: 1;`;
const chart = css`display: flex; gap: 3px;`;
const week = css`position: relative; flex: 1; display: flex; flex-direction: column; gap: 3px;`;
const month = css`height: 17px; font-size: 11px; white-space: nowrap; width: 0; color: ${COLORS.muted};`;
const cell = css`
  position: relative;
  height: 12px;
  border-radius: 2px;
  &:hover { outline: 1px solid ${COLORS.ink}; }
  & > span { display: none; }
  &:hover > span {
    display: block;
    position: absolute;
    z-index: 1;
    bottom: 18px;
    padding: 6px 9px;
    border-radius: 6px;
    background: var(--raised);
    box-shadow: 0 0 0 0.5px var(--line), 0 3px 10px rgba(0, 0, 0, 0.25);
    font-size: 11px;
    white-space: nowrap;
    pointer-events: none;
  }
`;
// Just the heading, for when no servers are running.
const headerOnly = css`padding-bottom: 18px; & > div { margin-bottom: 0; }`;
// A fixed height, so the dashboard keeps its size as more servers start and stop.
const serverList = css`
  flex: 1 0 112px;
  height: 112px;
  margin: 0 -8px;
  overflow-y: auto;
  & button {
    display: flex;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    width: 100%;
    height: 28px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    white-space: nowrap;
    outline: 0;
    cursor: pointer;
  }
  & button:disabled { cursor: default; }
  & button:hover:enabled, & button:focus-visible { background: var(--line); }
`;
const serverGrid = css`display: grid; grid-template-columns: repeat(3, 1fr); padding: 0 0 4px 18px;`;
const serverGridHalf = css`display: grid; grid-template-columns: repeat(2, 1fr); padding: 0 0 4px 18px;`;
const emptyBody = css`flex: 1; display: flex; align-items: center; justify-content: center; color: ${COLORS.muted};`;
const chevron = css`flex: none; width: 10px; transition: transform 0.12s; & svg { display: block; }`;
const clipped = css`min-width: 0; overflow: hidden; text-overflow: ellipsis;`;
const pushed = css`margin-left: auto;`;
const legend = css`display: flex; align-items: center; gap: 3px;`;
const swatch = css`width: 11px; height: 11px; border-radius: 2px;`;

const dateTime = (date) =>
  date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const dayKey = (date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

const Footer = ({ sources, children }) => {
  // With several sources, show the oldest so the time never overstates freshness.
  const times = sources.map((s) => s.updated_at).filter(Boolean);
  const errors = sources
    .filter((s) => s.error)
    .map((s) => (s.name ? `${s.name}: ` : "") + s.error + (s.data ? " (showing older data)" : ""));
  return (
    <div className={footer}>
      <span>Last Updated: {times.length ? dateTime(new Date(Math.min(...times) * 1000)) : "never"}</span>
      {errors.length > 0 && <span className={problem}>⚠ {errors.join(" · ")}</span>}
      {children}
    </div>
  );
};

const Bar = ({ label, value, percent, color = COLORS.accent }) => (
  <div className={row}>
    <div className={rowText}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
    <div className={track}>
      <div style={{ width: `${Math.min(percent, 100)}%`, height: "100%", borderRadius: 3, background: color }} />
    </div>
  </div>
);

const Claude = ({ source, className, handle }) => (
  <div className={className} data-box="claude">
    {handle}
    <div className={heading}>Claude usage</div>
    <div className={body}>
      {source.data &&
        source.data.windows.map(({ label, percent, resets_at }) => {
          const reset = resets_at && new Date(resets_at);
          if (reset && reset < new Date()) {
            return <Bar key={label} label={label} value="Window reset, waiting for new data" percent={0} />;
          }
          const color = percent >= 90 ? COLORS.critical : percent >= 75 ? COLORS.warning : COLORS.accent;
          return (
            <Bar
              key={label}
              label={<span>{label}{reset && <span className={muted}> · resets {dateTime(reset)}</span>}</span>}
              value={`${percent >= 75 ? "⚠ " : ""}${Math.round(percent)}% used`}
              percent={percent}
              color={color}
            />
          );
        })}
    </div>
    <Footer sources={[source]} />
  </div>
);

const inDays = (count) => `${count} ${count === 1 ? "day" : "days"}`;

const LeetCode = ({ source, className, handle, underButtons }) => (
  <div className={className} data-box="leetcode">
    {handle}
    <div className={heading} style={underButtons ? { paddingRight: 56 } : {}}>
      <span>LeetCode</span>
      {source.data && source.data.streak && (
        <span className={muted}>
          Streak: {inDays(source.data.streak.current)} · Longest: {inDays(source.data.streak.longest)}
        </span>
      )}
    </div>
    {source.data ? (
      <div className={leetcodeBody}>
        <div>
          <div className={hero}>{source.data.solved.All}</div>
          <div className={muted}>solved</div>
        </div>
        <div className={breakdown}>
          {["Easy", "Medium", "Hard"].map((level) => {
            const solved = source.data.solved[level];
            const total = source.data.totals[level];
            return <Bar key={level} label={level} value={`${solved} / ${total}`} percent={(100 * solved) / total} />;
          })}
        </div>
      </div>
    ) : <div className={body} />}
    <Footer sources={[source]} />
  </div>
);

const Contributions = ({ github, gitlab, className, handle, half, underButtons }) => {
  const hub = (github.data && github.data.days) || {};
  const lab = (gitlab.data && gitlab.data.days) || {};
  // Public GitHub days are in UTC, so its newest day can be ahead of the local date.
  const newest = [dayKey(new Date()), ...Object.keys(hub), ...Object.keys(lab)].sort().pop();
  const today = new Date(`${newest}T00:00`);
  // One column per week, Sunday to Saturday, ending with the current one. Half a box has
  // room for half a year at the same size.
  const columns = half ? 26 : 53;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - (columns - 1) * 7);
  const weeks = [];
  for (let w = 0; w < columns; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d);
      const key = dayKey(date);
      if (date <= today) days.push({ date, key, hub: hub[key] || 0, lab: lab[key] || 0 });
    }
    weeks.push(days);
  }
  const all = [].concat(...weeks);
  const hubTotal = all.reduce((sum, d) => sum + d.hub, 0);
  const labTotal = all.reduce((sum, d) => sum + d.lab, 0);
  // Quartiles of active days, so one huge day does not wash out the rest.
  const active = all.map((d) => d.hub + d.lab).filter(Boolean).sort((a, b) => a - b);
  const cuts = [0.25, 0.5, 0.75].map((q) => active[Math.floor(q * (active.length - 1))]);
  const color = (count) => COLORS.levels[count ? 1 + cuts.filter((cut) => count > cut).length : 0];

  return (
    <div className={className} data-box="contributions">
      {handle}
      <div className={heading} style={underButtons ? { paddingRight: 56 } : {}}>
        <span>{(hubTotal + labTotal).toLocaleString()} contributions{half ? "" : " in the last year"}</span>
        <span className={muted}>
          GitHub {github.data ? hubTotal.toLocaleString() : "–"} · GitLab {gitlab.data ? labTotal.toLocaleString() : "–"}
        </span>
      </div>
      <div className={chart}>
        {weeks.map((days, w) => {
          const first = days[0].date;
          const newMonth = w > 0 && first.getMonth() !== weeks[w - 1][0].date.getMonth();
          return (
            <div className={week} key={days[0].key}>
              <div className={month}>{newMonth && w < columns - 2 ? first.toLocaleString([], { month: "short" }) : ""}</div>
              {days.map((d) => (
                <div className={cell} key={d.key} style={{ background: color(d.hub + d.lab) }}>
                  <span style={w < columns / 2 ? { left: 0 } : { right: 0 }}>
                    <b>{d.hub + d.lab}</b> on {d.date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}
                    <br />GitHub {d.hub} · GitLab {d.lab}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <Footer sources={[{ ...github, name: "GitHub" }, { ...gitlab, name: "GitLab" }]}>
        <span className={legend}>
          Less {COLORS.levels.map((c) => <span key={c} className={swatch} style={{ background: c }} />)} More
        </span>
      </Footer>
    </div>
  );
};

const runningFor = (seconds) => {
  const [size, unit] = [[86400, "d"], [3600, "h"], [60, "m"]].find(([length]) => seconds >= length) || [];
  return size ? `${Math.floor(seconds / size)}${unit}` : "just started";
};

// The address goes through a shell, so anything but a plain local one is refused.
const openServer = (url) => {
  if (/^http:\/\/localhost:\d+(\/[\w.\/-]*)?$/.test(url)) run(`open ${url}`).catch(() => {});
};

const Server = ({ server, children }) => (
  <button
    disabled={!server.url}
    title={[server.kind, server.url && `Open ${server.url}`].filter(Boolean).join(" · ")}
    onClick={() => openServer(server.url)}
  >
    {children}
  </button>
);

const Project = ({ project, open, half, dispatch }) => {
  const { name, servers, seconds } = project;
  const time = <span className={`${muted} ${pushed}`}>{runningFor(seconds)}</span>;
  if (servers.length === 1) {
    const [server] = servers;
    return (
      <Server server={server}>
        <span className={chevron} />
        <span className={clipped}>{name}</span>
        <span className={`${muted} ${clipped}`}>{server.kind || (server.name !== name ? server.name : "")}</span>
        <span>:{server.port}</span>
        {time}
      </Server>
    );
  }
  return (
    <div>
      <button aria-expanded={open} onClick={() => dispatch({ type: "EXPAND", id: project.id })}>
        <span className={chevron} style={open ? { transform: "rotate(90deg)" } : {}}>
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.5 1.5L7 5L3.5 8.5" />
          </svg>
        </span>
        <span className={clipped}>{name}</span>
        <span className={muted}>{servers.length} services</span>
        {time}
      </button>
      {open && (
        <div className={half ? serverGridHalf : serverGrid}>
          {servers.map((server) => (
            <Server key={`${server.name}:${server.port}`} server={server}>
              <span className={clipped}>{server.name}</span>
              {server.port ? <span>:{server.port}</span> : <span className={muted}>no open port</span>}
              {server.kind && !half && <span className={`${muted} ${clipped}`}>{server.kind}</span>}
            </Server>
          ))}
        </div>
      )}
    </div>
  );
};

const runningProjects = (servers) => (servers && servers.data && servers.data.projects) || [];

const Servers = ({ source, expanded, className, handle, half, paired, underButtons, dispatch }) => {
  const projects = runningProjects(source);
  if (projects.length === 0 && paired) {
    // Beside another box this one is as tall as its neighbor, so it says more than a heading.
    return (
      <div className={className} data-box="servers">
        {handle}
        <div className={heading}>Dev servers</div>
        <div className={emptyBody}>{source.error ? "" : "No dev servers running"}</div>
        <Footer sources={[source]} />
      </div>
    );
  }
  if (projects.length === 0) {
    return (
      <div className={`${className} ${headerOnly}`} data-box="servers">
        {handle}
        <div className={heading} style={underButtons ? { paddingRight: 56 } : {}}>
          <span>Dev servers</span>
          {source.error ? <span className={problem}>⚠ {source.error}</span> : <span className={muted}>None running</span>}
        </div>
      </div>
    );
  }
  return (
    <div className={className} data-box="servers">
      {handle}
      <div className={heading} style={underButtons ? { paddingRight: 56 } : {}}>
        <span>Dev servers</span>
        <span className={muted}>{projects.length} {projects.length === 1 ? "project" : "projects"} running</span>
      </div>
      {/* Pressing a row should not start dragging the dashboard. */}
      <div className={serverList} onMouseDown={(e) => { if (e.target.closest("button")) e.stopPropagation(); }}>
        {projects.map((project) => (
          <Project key={project.id} project={project} open={expanded.includes(project.id)} half={half} dispatch={dispatch} />
        ))}
      </div>
      <Footer sources={[source]} />
    </div>
  );
};

// Quits the whole app, which also stops its local server and every other widget.
const quit = (dispatch) =>
  run("/bin/bash coding-widget/lib/quit.sh").catch(() => dispatch({ type: "QUIT_FAILED" }));

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let dashboardElement = null;

// Every few seconds, moves desktop icons out from under the dashboard.
const keepIconsClear = async (isCurrent, dispatch) => {
  // Skip ordinary browsers, where the dashboard is not really on the desktop.
  if (!window.webkit || !window.webkit.messageHandlers) return;
  while (isCurrent()) {
    await pause(5000);
    const { screen } = window;
    // Finder measures from the top of the main screen; this page starts below the menu bar.
    const menuBar = screen.height - window.innerHeight;
    const onMainScreen = !screen.availLeft && (screen.availTop || 0) <= menuBar;
    const box = dashboardElement && dashboardElement.getBoundingClientRect();
    if (!box || !box.width || !onMainScreen) continue;
    const place = [box.left, box.top + menuBar, box.width, box.height].map(Math.round).join(" ");
    const result = await run(`osascript -l JavaScript coding-widget/lib/clear-icons.js ${place}`).catch(() => "");
    if (result.trim() === "denied") {
      dispatch({ type: "FINDER_DENIED" });
      return;
    }
  }
};

const refreshServers = async (dispatch) => {
  try {
    dispatch({ type: "SERVERS", servers: JSON.parse(await run("/usr/bin/python3 coding-widget/lib/servers.py")) });
  } catch (e) {
    dispatch({ type: "SERVERS", servers: { error: "Could not list servers" } });
  }
};

// Looks for servers every few seconds, but only while their box is open.
const watchServers = async (isCurrent, dispatch) => {
  while (isCurrent()) {
    if (!currentSettings.closed.includes("servers")) await refreshServers(dispatch);
    await pause(SERVERS_EVERY);
  }
};

export const init = (dispatch) => {
  // Only the newest loops keep going if Übersicht loads the widget again.
  const loop = (window.codingWidgetLoop = {});
  const isCurrent = () => window.codingWidgetLoop === loop;
  watchMissionControl(isCurrent, dispatch);
  keepIconsClear(isCurrent, dispatch);
  watchServers(isCurrent, dispatch);
  closeMenuWhenLeaving(dispatch);
};

// Hides the dashboard during Mission Control, like the built-in widgets. Each run of
// the helper waits for the next change; exec lets it notice when Übersicht quits.
const watchMissionControl = async (isCurrent, dispatch) => {
  let open = false;
  while (isCurrent()) {
    const started = Date.now();
    let next = false; // If the helper is missing or fails, stay visible.
    try {
      const output = await run(`exec coding-widget/lib/mission-control-watch ${open ? "open" : "closed"}`);
      next = output.trim() === "open";
    } catch (e) {
      await pause(30000);
    }
    if (next !== open) dispatch({ type: "MISSION_CONTROL", open: next });
    else if (Date.now() - started < 1000) await pause(1000);
    open = next;
  }
};

const between = (value, low, high) => Math.max(low, Math.min(value, Math.max(low, high)));

// The height of each box, close to the real one. A row is as tall as its tallest box.
const boxHeight = (box, row, serversRunning) => {
  if (box === "servers") return serversRunning ? 207 : row.length === 1 ? 56 : 0;
  return box === "claude" && row.length === 1 ? CLAUDE_HEIGHT : 219;
};

// The dashboard's height is its boxes, which scale, plus gaps between rows, which do not.
const rowGap = (rows) => NATIVE_GAP * Math.max(0, rows.length - 1);

const widthOnScreen = (scale, narrow) => (narrow ? (WIDTH * scale - NATIVE_GAP) / 2 : WIDTH * scale);

const snap = (value, offset) => {
  const nearest = offset + NATIVE_GRID * Math.round((value - offset) / NATIVE_GRID);
  return Math.abs(nearest - value) <= SNAP_DISTANCE ? nearest : value;
};

// Lines the dashboard up with Apple's widgets when it is close, and keeps it on
// screen, including after moving to a smaller display.
const fit = (layout, { boxes, gap, narrow }) => {
  const wanted = layout || { x: (window.innerWidth - WIDTH) / 2, y: TOP, scale: 1 };
  const largest = Math.min(MAX_SCALE, window.innerWidth / WIDTH, (window.innerHeight - gap) / boxes);
  const scale = between(snap(wanted.scale * WIDTH, -NATIVE_GAP) / WIDTH, MIN_SCALE, largest);
  return {
    x: between(snap(wanted.x, NATIVE_GAP), 0, window.innerWidth - widthOnScreen(scale, narrow)),
    y: between(snap(wanted.y, NATIVE_GAP), 0, window.innerHeight - boxes * scale - gap),
    scale,
  };
};

const position = ({ x, y, scale }) => ({ left: x, top: y, transform: `scale(${scale})`, "--scale": scale });

const saveLayout = (layout, dispatch) => {
  try {
    if (layout) localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    else localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    // Storage is unavailable; the layout still applies until the next reload.
  }
  dispatch({ type: "LAYOUT", layout });
};

// Follows the mouse until it is released. `change` turns the distance moved into a layout.
const startDrag = (event, element, dispatch, change) => {
  // Control-click is a right-click.
  if (event.button !== 0 || event.ctrlKey) return;
  event.preventDefault();
  // Copied now because React clears the event once this handler returns.
  const { clientX, clientY } = event;
  const box = element.getBoundingClientRect();
  const start = { x: box.left, y: box.top, scale: parseFloat(element.style.getPropertyValue("--scale")) };
  const rows = arrange(currentSettings);
  const gap = rowGap(rows);
  const height = { boxes: element.offsetHeight - gap / start.scale, gap, narrow: isNarrow(rows) };
  let layout = null;
  const move = (e) => {
    const dx = e.clientX - clientX;
    const dy = e.clientY - clientY;
    // Ignore tiny movements, so a plain click changes nothing.
    if (!layout && Math.hypot(dx, dy) < 3) return;
    layout = fit(change(start, dx, dy, height), height);
    Object.assign(element.style, {
      left: `${layout.x}px`, top: `${layout.y}px`, transform: `scale(${layout.scale})`,
    });
    element.style.setProperty("--scale", layout.scale);
  };
  const stop = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", stop);
    if (layout) saveLayout(layout, dispatch);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", stop);
};

// Moves a box to wherever the mouse goes, rearranging the others along the way.
const startMoving = (event, box, dispatch) => {
  event.stopPropagation();
  if (event.button !== 0 || event.ctrlKey) return;
  event.preventDefault();
  dispatch({ type: "MOVING", box });
  let last = null;
  const move = (e) => {
    const element = document.elementFromPoint(e.clientX, e.clientY);
    const over = element && element.closest("[data-box]");
    const target = over && over.getAttribute("data-box");
    if (!target) return;
    // After a move the mouse can still be over the same neighbor, or for a full box over the
    // other half of the same row. Moving again would send the box straight back.
    const row = arrange(currentSettings).find((items) => items.some((item) => item.box === target));
    const place = isHalf(currentSettings, box) ? target : row.map((item) => item.box).sort().join();
    if (place === last) return;
    last = place;
    if (target !== box) saveSettings({ order: reorder(currentSettings, box, target) }, dispatch);
  };
  const stop = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", stop);
    dispatch({ type: "MOVING", box: null });
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", stop);
};

const moveBy = (start, dx, dy) => ({ ...start, x: start.x + dx, y: start.y + dy });

// The top-left corner stays put, so growth stops at the edge of the screen.
const resizeBy = (start, dx, dy, { boxes, gap }) => ({
  ...start,
  scale: between(
    start.scale + (dx / WIDTH + dy / boxes) / 2,
    MIN_SCALE,
    Math.min((window.innerWidth - start.x) / WIDTH, (window.innerHeight - start.y - gap) / boxes)
  ),
});

const Gear = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <path d="M8.7 4.2L8.9 1.9L11.1 1.9L11.3 4.2L13.2 4.9L14.9 3.5L16.5 5.1L15.1 6.8L15.8 8.7L18.1 8.9L18.1 11.1L15.8 11.3L15.1 13.2L16.5 14.9L14.9 16.5L13.2 15.1L11.3 15.8L11.1 18.1L8.9 18.1L8.7 15.8L6.8 15.1L5.1 16.5L3.5 14.9L4.9 13.2L4.2 11.3L1.9 11.1L1.9 8.9L4.2 8.7L4.9 6.8L3.5 5.1L5.1 3.5L6.8 4.9Z" />
    <circle cx="10" cy="10" r="2.7" />
  </svg>
);

const Grip = ({ box, dispatch }) => (
  <span data-grip className={grip} title="Drag to reorder" onMouseDown={(e) => startMoving(e, box, dispatch)}>
    <svg width="7" height="12" viewBox="0 0 7 12" fill="currentColor">
      {[1.5, 6, 10.5].map((y) => [1.5, 5.5].map((x) => <circle key={`${x},${y}`} cx={x} cy={y} r="1.1" />))}
    </svg>
  </span>
);

const Check = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1.5 5.5L4 8L8.5 2" />
  </svg>
);

const MenuItem = ({ checked, onClick, children }) => (
  <button
    className={menuItem}
    role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
    aria-checked={checked}
    onClick={onClick}
  >
    <span>{checked && <Check />}</span>{children}
  </button>
);

// Places a menu at a point on the screen, moved if needed so that all of it shows. The
// dashboard's scale is undone, so the menu is always the size of a real one.
const Menu = ({ x, y, height, place, children }) => {
  const left = between(x, 4, window.innerWidth - MENU_WIDTH - 4);
  const top = between(y, 4, window.innerHeight - height - 4);
  return (
    <div
      className={menu}
      role="menu"
      style={{
        left: (left - place.x) / place.scale,
        top: (top - place.y) / place.scale,
        transform: `scale(${1 / place.scale})`,
        transformOrigin: "0 0",
      }}
    >
      {children}
    </div>
  );
};

const SettingsMenu = ({ settings, place, right, dispatch }) => (
  <Menu
    x={right - 12 * place.scale - MENU_WIDTH}
    y={place.y + 42 * place.scale}
    height={254}
    place={place}
  >
    <div className={menuTitle}>Show</div>
    {settings.order.map((box) => {
      const open = !settings.closed.includes(box);
      return <MenuItem key={box} checked={open} onClick={() => setClosed(box, open, dispatch)}>{BOXES[box].name}</MenuItem>;
    })}
    <div className={menuLine} />
    <div className={menuTitle}>Appearance</div>
    {Object.keys(MODES).map((mode) => (
      <MenuItem key={mode} checked={settings.mode === mode} onClick={() => saveSettings({ mode }, dispatch)}>{mode}</MenuItem>
    ))}
    <div className={menuLine} />
    <div className={menuTitle}>Accent Color</div>
    <div className={swatches}>
      {Object.keys(ACCENTS).map((accent) => (
        <button
          key={accent}
          className={swatchButton}
          role="menuitemradio"
          aria-checked={settings.accent === accent}
          aria-label={accent}
          title={accent}
          style={{ background: ACCENTS[accent].swatch }}
          onClick={() => saveSettings({ accent }, dispatch)}
        >
          {settings.accent === accent && <Check />}
        </button>
      ))}
    </div>
  </Menu>
);

// The right-click menu: this box's width, closing it, and reopening any that are closed.
const BoxMenu = ({ box, x, y, settings, place, dispatch }) => {
  const { closed } = settings;
  const shown = [].concat(...arrange(settings)).find((item) => item.box === box);
  const items = (shown ? 3 : 0) + closed.length;
  const lines = (shown ? 1 : 0) + (shown && closed.length > 0 ? 1 : 0);
  return (
    <Menu x={x} y={y} height={10 + 22 * items + 11 * lines} place={place}>
      {shown && <MenuItem checked={!shown.half} onClick={() => setWidth(box, "full", dispatch)}>Full Width</MenuItem>}
      {shown && <MenuItem checked={shown.half} onClick={() => setWidth(box, "half", dispatch)}>Half Width</MenuItem>}
      {shown && <div className={menuLine} />}
      {shown && <MenuItem onClick={() => setClosed(box, true, dispatch)}>Close {BOXES[box].name}</MenuItem>}
      {shown && closed.length > 0 && <div className={menuLine} />}
      {closed.map((other) => (
        <MenuItem key={other} onClick={() => setClosed(other, false, dispatch)}>Reopen {BOXES[other].name}</MenuItem>
      ))}
    </Menu>
  );
};

const openBoxMenu = (event, settings, dispatch) => {
  event.preventDefault();
  if (event.target.closest("[data-settings]")) return;
  const element = event.target.closest("[data-box]");
  const box = element ? element.getAttribute("data-box") : null;
  if (!box && settings.closed.length === 0) return;
  dispatch({ type: "MENU", menu: { type: "box", box, x: event.clientX, y: event.clientY } });
};

// Closes the menu on a click elsewhere, on Escape, or when another app takes over.
const closeMenuWhenLeaving = (dispatch) => {
  const close = () => dispatch({ type: "MENU", menu: null });
  const listeners = {
    mousedown: (e) => {
      if (!(e.target.closest && e.target.closest("[data-settings]"))) close();
    },
    keydown: (e) => {
      if (e.key === "Escape") close();
    },
    // Buttons also send blur when they are removed, which happens mid-render. Updating
    // then would throw, so react only when the whole window loses focus.
    blur: (e) => {
      if (e.target === window) close();
    },
  };
  Object.keys(listeners).forEach((name) => {
    const old = (window.codingWidgetMenu || {})[name];
    if (old) window.removeEventListener(name, old, true);
    window.addEventListener(name, listeners[name], true);
  });
  window.codingWidgetMenu = listeners;
};

// Only used to fit the dashboard before it is measured.
const typicalHeight = (rows, serversRunning) => ({
  boxes: rows.reduce((sum, row) => sum + Math.max(...row.map(({ box }) => boxHeight(box, row, serversRunning))), 0) || 54,
  gap: rowGap(rows),
  narrow: isNarrow(rows),
});

const Boxes = ({ sources, servers, expanded, rows, moving, dispatch }) => {
  if (rows.length === 0) {
    return <div className={panel}>All boxes are closed. Right-click here to reopen one.</div>;
  }
  const content = (box, props) => {
    if (box === "leetcode" && sources.leetcode) return <LeetCode key={box} source={sources.leetcode} {...props} />;
    if (box === "claude" && sources.claude) return <Claude key={box} source={sources.claude} {...props} />;
    if (box === "contributions" && sources.github && sources.gitlab) {
      return <Contributions key={box} github={sources.github} gitlab={sources.gitlab} {...props} />;
    }
    if (box === "servers" && servers) {
      return <Servers key={box} source={servers} expanded={expanded} dispatch={dispatch} {...props} />;
    }
    return <div key={box} className={props.className} data-box={box}>{props.handle}Loading…</div>;
  };
  return (
    <div className={grid} style={isNarrow(rows) ? { gridTemplateColumns: "1fr" } : {}}>
      {[].concat(...rows.map((row, r) => row.map(({ box, half }, i) => content(box, {
        className: [panel, !half && wide, box === moving && movingPanel].filter(Boolean).join(" "),
        handle: <Grip box={box} dispatch={dispatch} />,
        half,
        paired: row.length === 2,
        // The gear and × sit on the last box of the first row.
        underButtons: r === 0 && i === row.length - 1,
      }))))}
    </div>
  );
};

export const render = ({ sources, servers, expanded, moving, failure, notice, layout, covered, settings, menu: openMenu }, dispatch) => {
  const rows = arrange(settings);
  const narrow = isNarrow(rows);
  const place = fit(layout, typicalHeight(rows, runningProjects(servers).length > 0));
  // The buttons and the resize corner stay on a box when their row has only a half one.
  const topInset = !narrow && isLoneHalf(rows[0]);
  const bottomInset = !narrow && isLoneHalf(rows[rows.length - 1]);
  const settingsOpen = Boolean(openMenu && openMenu.type === "settings");
  return (
    <div
      className={dashboard}
      ref={(element) => { dashboardElement = element; }}
      style={{
        ...themeVariables(settings),
        ...position(place),
        ...(narrow ? { width: `calc((${WIDTH}px - ${NATIVE_GAP}px / var(--scale)) / 2)` } : {}),
        opacity: covered ? 0 : 1,
        pointerEvents: covered ? "none" : "auto",
      }}
      onMouseDown={(e) => startDrag(e, e.currentTarget, dispatch, moveBy)}
      onContextMenu={(e) => openBoxMenu(e, settings, dispatch)}
    >
      {openMenu && (
        <div
          className={backdrop}
          style={{
            left: -place.x / place.scale,
            top: -place.y / place.scale,
            width: window.innerWidth / place.scale,
            height: window.innerHeight / place.scale,
          }}
          onMouseDown={(e) => e.stopPropagation()}
        />
      )}
      {sources ? <Boxes sources={sources} servers={servers} expanded={expanded} rows={rows} moving={moving} dispatch={dispatch} /> : <div className={panel}>Loading…</div>}
      {(failure || notice) && <div className={problem}>⚠ {failure || notice}</div>}
      <div data-settings onMouseDown={(e) => e.stopPropagation()}>
        <div className={cornerButtons} style={topInset ? { right: `calc(${HALF_INSET} + 12px)` } : {}}>
          <button
            className={cornerButton}
            title="Settings"
            aria-label="Settings"
            aria-haspopup="menu"
            aria-expanded={settingsOpen}
            onClick={() => dispatch({ type: "MENU", menu: settingsOpen ? null : { type: "settings" } })}
          ><Gear /></button>
          <button
            className={`${cornerButton} ${quitButton}`}
            aria-label="Quit Übersicht and close all of its widgets"
            onClick={() => quit(dispatch)}
          >
            ×<span>This closes all Übersicht widgets</span>
          </button>
        </div>
        {settingsOpen && (
          <SettingsMenu
            settings={settings}
            place={place}
            right={place.x + widthOnScreen(place.scale, narrow || topInset)}
            dispatch={dispatch}
          />
        )}
        {openMenu && openMenu.type === "box" && (
          <BoxMenu {...openMenu} settings={settings} place={place} dispatch={dispatch} />
        )}
      </div>
      <div
        className={resizeHandle}
        style={bottomInset ? { right: `calc(${HALF_INSET})` } : {}}
        title="Drag to resize, double-click to reset"
        onMouseDown={(e) => {
          e.stopPropagation();
          startDrag(e, e.currentTarget.parentElement, dispatch, resizeBy);
        }}
        onDoubleClick={() => saveLayout(null, dispatch)}
      />
    </div>
  );
};
