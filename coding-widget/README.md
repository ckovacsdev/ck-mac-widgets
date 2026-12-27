# coding-widget

![The dashboard on a macOS desktop: LeetCode progress and Claude usage on top, a year of GitHub and GitLab contributions below](screenshot.png)

A live desktop dashboard for macOS:

- **Top left:** LeetCode problems solved, with your current and longest daily streaks
- **Top right:** Claude Pro/Max usage limits (5-hour and weekly)
- **Bottom:** GitHub and GitLab contributions, added together per day

Each panel shows when it was last updated. If a refresh fails, it keeps the last good data and says so.

## Setup

You need [Übersicht](https://tracesof.net/uebersicht/) (`brew install --cask ubersicht`), Apple's Command Line Tools (`xcode-select --install`) and, for the Claude panel, [Claude Code](https://claude.com/claude-code) logged in to a Pro or Max plan.

1. Run `./setup.sh`. The first run creates `config.json`.
2. Put your usernames in `config.json`.
3. Run `./setup.sh` again.

## No API keys

- **GitHub, GitLab and LeetCode:** the widget reads public profile data, using only your usernames.
- **Claude:** it asks the installed `claude` program, which uses its own login. The widget never sees that login.

`config.json` holds only usernames and is ignored by git.

To count private contributions, turn on the private contributions setting in your GitHub and GitLab profiles. Anyone can then see your daily counts, but not the repositories or details.

## Good to know

- Claude refreshes every 5 minutes; everything else every 15. To refresh now, run `/usr/bin/python3 lib/fetch.py --force`; the widget picks it up within a minute.
- The Claude panel asks the installed `claude` program for usage through an experimental request. It uses no tokens from your plan, but a Claude Code update could break it. The LeetCode, GitHub and GitLab sources are also unofficial and could change.
- GitHub's public calendar uses UTC days, so evening work in the Americas can appear under the next day.
- LeetCode streaks count any day with a submission, using UTC days as LeetCode does.
- Commits mirrored between GitHub and GitLab count twice.
- Hover over a day to see the GitHub/GitLab split. If hovering does nothing, turn on **Enable interaction** in Übersicht's preferences.
- The × in the top-right corner quits Übersicht, which stops its local server and any other widgets you run in it; hovering over it shows a reminder. To start again, open Übersicht from Applications. This, moving and resizing need **Enable interaction** too.
- The dashboard hides while Mission Control is open. `setup.sh` builds a small helper for this, because Übersicht has no setting for it. The helper relies on how the macOS Dock behaves, so a macOS update could break it; the dashboard would then just stay visible.
- Desktop icons under the dashboard move to the nearest free space within a few seconds. Only their position changes, never the files. macOS asks once to let Übersicht control Finder; if you decline, icons stay put. This works on the main display, and only when icons are not sorted or in Stacks.
- Right-click a box to close it. A closed box makes no requests for data. To bring it back, right-click any other box, or use the gear menu.
- The gear in the top-right corner shows or hides boxes, switches between light and dark and sets the accent color. Your choice is remembered.
- Drag the dashboard anywhere to move it, or drag its bottom-right corner to resize it. Double-click that corner to reset both. Near Apple's widgets it snaps to the same grid and spacing. Your layout is remembered.
