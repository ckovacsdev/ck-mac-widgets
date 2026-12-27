import { css, run } from "uebersicht";

// Size and starting position of the dashboard, in screen points. Dragging and
// resizing it are remembered in Übersicht's local storage.
const TOP = 40;
const WIDTH = 860;
const MIN_SCALE = 0.5;
const MAX_SCALE = 2.5;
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

export const command = "/usr/bin/python3 coding-widget/lib/fetch.py";
export const refreshFrequency = 60 * 1000;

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
  const { mode, accent } = saved || {};
  const known = (options, name) => Object.prototype.hasOwnProperty.call(options, name);
  return { mode: known(MODES, mode) ? mode : "Dark", accent: known(ACCENTS, accent) ? accent : "Blue" };
};

// A null layout means the default: full size, centered near the top.
export const initialState = {
  sources: null,
  failure: null,
  notice: null,
  layout: loadLayout(),
  covered: false,
  settings: loadSettings(),
  menuOpen: false,
};

export const updateState = (event, previous) => {
  if (event.type === "QUIT_FAILED") return { ...previous, failure: "Could not quit Übersicht" };
  if (event.type === "FINDER_DENIED") {
    return { ...previous, notice: "To keep icons clear, allow Übersicht to control Finder in Privacy & Security > Automation" };
  }
  if (event.type === "MISSION_CONTROL") return { ...previous, covered: event.open, menuOpen: false };
  if (event.type === "MENU") return { ...previous, menuOpen: event.open };
  if (event.type === "SETTINGS") return { ...previous, settings: event.settings, menuOpen: false };
  if (event.type === "LAYOUT") return { ...previous, layout: event.layout };
  try {
    return { ...previous, sources: JSON.parse(event.output), failure: null };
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
  width: 24px;
  height: 24px;
  cursor: nwse-resize;
  &::after {
    content: "";
    position: absolute;
    right: 6px;
    bottom: 6px;
    width: 8px;
    height: 8px;
    border: solid ${COLORS.muted};
    border-width: 0 2px 2px 0;
    border-radius: 0 0 4px 0;
  }
  &:hover::after { border-color: ${COLORS.ink}; }
`;
const grid = css`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
`;
const panel = css`
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 18px 20px 14px;
  border-radius: 14px;
  background: var(--panel);
  -webkit-backdrop-filter: blur(20px);
`;
const wide = css`grid-column: 1 / -1;`;
const heading = css`
  display: flex;
  justify-content: space-between;
  margin-bottom: 14px;
  font-size: 14px;
  font-weight: 600;
`;
const cornerButtons = css`position: absolute; top: 12px; right: 12px; display: flex; gap: 2px;`;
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
// Sized and spaced like a macOS menu.
const menu = css`
  position: absolute;
  z-index: 2;
  top: 42px;
  right: 12px;
  width: 208px;
  box-sizing: border-box;
  padding: 5px;
  border-radius: 10px;
  background: var(--raised);
  box-shadow: 0 0 0 0.5px var(--line), 0 10px 30px rgba(0, 0, 0, 0.35);
  transform-origin: 100% 0;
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

const Claude = ({ source }) => (
  <div className={panel}>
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

const LeetCode = ({ source }) => (
  <div className={panel}>
    <div className={heading}>LeetCode</div>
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

const Contributions = ({ github, gitlab }) => {
  const hub = (github.data && github.data.days) || {};
  const lab = (gitlab.data && gitlab.data.days) || {};
  // Public GitHub days are in UTC, so its newest day can be ahead of the local date.
  const newest = [dayKey(new Date()), ...Object.keys(hub), ...Object.keys(lab)].sort().pop();
  const today = new Date(`${newest}T00:00`);
  // 53 columns, Sunday to Saturday, ending with the current week.
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - 52 * 7);
  const weeks = [];
  for (let w = 0; w < 53; w++) {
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
    <div className={`${panel} ${wide}`}>
      <div className={heading}>
        <span>{(hubTotal + labTotal).toLocaleString()} contributions in the last year</span>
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
              <div className={month}>{newMonth && w < 51 ? first.toLocaleString([], { month: "short" }) : ""}</div>
              {days.map((d) => (
                <div className={cell} key={d.key} style={{ background: color(d.hub + d.lab) }}>
                  <span style={w < 27 ? { left: 0 } : { right: 0 }}>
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

export const init = (dispatch) => {
  // Only the newest loops keep going if Übersicht loads the widget again.
  const loop = (window.codingWidgetLoop = {});
  const isCurrent = () => window.codingWidgetLoop === loop;
  watchMissionControl(isCurrent, dispatch);
  keepIconsClear(isCurrent, dispatch);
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

// Keeps the dashboard on screen, including after moving to a smaller display.
const fit = (layout, height) => {
  const wanted = layout || { x: (window.innerWidth - WIDTH) / 2, y: TOP, scale: 1 };
  const largest = Math.min(MAX_SCALE, window.innerWidth / WIDTH, window.innerHeight / height);
  const scale = between(wanted.scale, MIN_SCALE, largest);
  return {
    x: between(wanted.x, 0, window.innerWidth - WIDTH * scale),
    y: between(wanted.y, 0, window.innerHeight - height * scale),
    scale,
  };
};

const position = ({ x, y, scale }) => ({ left: x, top: y, transform: `scale(${scale})` });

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
  if (event.button !== 0) return;
  event.preventDefault();
  // Copied now because React clears the event once this handler returns.
  const { clientX, clientY } = event;
  const height = element.offsetHeight;
  const box = element.getBoundingClientRect();
  const start = { x: box.left, y: box.top, scale: box.width / WIDTH };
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
  };
  const stop = () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", stop);
    if (layout) saveLayout(layout, dispatch);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", stop);
};

const moveBy = (start, dx, dy) => ({ ...start, x: start.x + dx, y: start.y + dy });

// The top-left corner stays put, so growth stops at the edge of the screen.
const resizeBy = (start, dx, dy, height) => ({
  ...start,
  scale: between(
    start.scale + (dx / WIDTH + dy / height) / 2,
    MIN_SCALE,
    Math.min((window.innerWidth - start.x) / WIDTH, (window.innerHeight - start.y) / height)
  ),
});

const Gear = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    <path d="M8.7 4.2L8.9 1.9L11.1 1.9L11.3 4.2L13.2 4.9L14.9 3.5L16.5 5.1L15.1 6.8L15.8 8.7L18.1 8.9L18.1 11.1L15.8 11.3L15.1 13.2L16.5 14.9L14.9 16.5L13.2 15.1L11.3 15.8L11.1 18.1L8.9 18.1L8.7 15.8L6.8 15.1L5.1 16.5L3.5 14.9L4.9 13.2L4.2 11.3L1.9 11.1L1.9 8.9L4.2 8.7L4.9 6.8L3.5 5.1L5.1 3.5L6.8 4.9Z" />
    <circle cx="10" cy="10" r="2.7" />
  </svg>
);

const Check = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1.5 5.5L4 8L8.5 2" />
  </svg>
);

const SettingsMenu = ({ settings, scale, dispatch }) => {
  const choose = (change) => {
    const next = { ...settings, ...change };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch (e) {
      // Storage is unavailable; the choice still applies until the next reload.
    }
    dispatch({ type: "SETTINGS", settings: next });
  };
  // Undo the dashboard's scale, so the menu is always the size of a real one.
  return (
    <div className={menu} role="menu" style={{ transform: `scale(${1 / scale})` }}>
      <div className={menuTitle}>Appearance</div>
      {Object.keys(MODES).map((mode) => (
        <button
          key={mode}
          className={menuItem}
          role="menuitemradio"
          aria-checked={settings.mode === mode}
          onClick={() => choose({ mode })}
        >
          <span>{settings.mode === mode && <Check />}</span>{mode}
        </button>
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
            onClick={() => choose({ accent })}
          >
            {settings.accent === accent && <Check />}
          </button>
        ))}
      </div>
    </div>
  );
};

// Closes the menu on a click elsewhere, on Escape, or when another app takes over.
const closeMenuWhenLeaving = (dispatch) => {
  const close = () => dispatch({ type: "MENU", open: false });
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

// Close to the real height; only used to fit the dashboard before it is measured.
const TYPICAL_HEIGHT = 450;

export const render = ({ sources, failure, notice, layout, covered, settings, menuOpen }, dispatch) => {
  const place = fit(layout, TYPICAL_HEIGHT);
  return (
    <div
      className={dashboard}
      ref={(element) => { dashboardElement = element; }}
      style={{
        ...themeVariables(settings),
        ...position(place),
        opacity: covered ? 0 : 1,
        pointerEvents: covered ? "none" : "auto",
      }}
      onMouseDown={(e) => startDrag(e, e.currentTarget, dispatch, moveBy)}
    >
      {sources ? (
        <div className={grid}>
          <LeetCode source={sources.leetcode} />
          <Claude source={sources.claude} />
          <Contributions github={sources.github} gitlab={sources.gitlab} />
        </div>
      ) : <div className={panel}>Loading…</div>}
      {(failure || notice) && <div className={problem}>⚠ {failure || notice}</div>}
      <div data-settings onMouseDown={(e) => e.stopPropagation()}>
        <div className={cornerButtons}>
          <button
            className={cornerButton}
            title="Settings"
            aria-label="Settings"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => dispatch({ type: "MENU", open: !menuOpen })}
          ><Gear /></button>
          <button className={cornerButton} title="Quit Übersicht" aria-label="Quit Übersicht" onClick={() => quit(dispatch)}>×</button>
        </div>
        {menuOpen && <SettingsMenu settings={settings} scale={place.scale} dispatch={dispatch} />}
      </div>
      <div
        className={resizeHandle}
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
