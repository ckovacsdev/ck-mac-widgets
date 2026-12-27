import { css, run } from "uebersicht";

// Position and width of the dashboard, in screen points.
const TOP = 40;
const WIDTH = 860;

const COLORS = {
  ink: "#efefef",
  muted: "#a6a6a6",
  accent: "#338ced",
  warning: "#fbb315",
  critical: "#dc3c3d",
  // No activity, then low to high.
  levels: ["rgba(255,255,255,0.07)", "#0f4a96", "#2370cd", "#519ced", "#b6d5f8"],
};

export const command = "/usr/bin/python3 coding-widget/lib/fetch.py";
export const refreshFrequency = 60 * 1000;
export const initialState = { sources: null, failure: null };

export const updateState = (event, previous) => {
  if (event.type === "QUIT_FAILED") return { ...previous, failure: "Could not quit Übersicht" };
  try {
    return { sources: JSON.parse(event.output), failure: null };
  } catch (e) {
    return { ...previous, failure: String(event.error || "The data script failed") };
  }
};

export const className = `
  top: ${TOP}px;
  left: 50%;
  width: ${WIDTH}px;
  margin-left: -${WIDTH / 2}px;
  color: ${COLORS.ink};
  font: 13px/1.4 -apple-system, BlinkMacSystemFont, sans-serif;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
  cursor: default;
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
  background: rgba(25, 25, 25, 0.88);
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
const closeButton = css`
  position: absolute;
  top: 12px;
  right: 12px;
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
  &:hover, &:focus-visible { background: rgba(255, 255, 255, 0.14); color: ${COLORS.ink}; }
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
const track = css`height: 6px; border-radius: 3px; background: rgba(51, 140, 237, 0.22); overflow: hidden;`;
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
    background: #383838;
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

export const render = ({ sources, failure }, dispatch) => (
  <div>
    {sources ? (
      <div className={grid}>
        <Claude source={sources.claude} />
        <LeetCode source={sources.leetcode} />
        <Contributions github={sources.github} gitlab={sources.gitlab} />
      </div>
    ) : <div className={panel}>Loading…</div>}
    {failure && <div className={problem}>⚠ {failure}</div>}
    <button className={closeButton} title="Quit Übersicht" aria-label="Quit Übersicht" onClick={() => quit(dispatch)}>×</button>
  </div>
);
