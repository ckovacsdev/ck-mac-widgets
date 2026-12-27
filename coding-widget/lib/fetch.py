#!/usr/bin/python3
"""Print dashboard data as JSON. Standard library only (macOS Python 3.9+).

    fetch.py [--force] [claude] [leetcode] [github] [gitlab]

Only the named sources are contacted and printed; with no names, all of them are.

Each source is cached and refreshed on its own schedule. When a refresh fails,
the last good data is kept and an error is reported beside it.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path.home() / "Library/Caches/coding-widget/data.json"
RETRY_SECONDS = 120
MAX_RESPONSE_BYTES = 5 * 1024 * 1024


class SetupNeeded(Exception):
    """Something the user has to configure. The message is shown in the widget."""


class HttpsOnlyRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not newurl.startswith("https://"):
            raise RuntimeError("Blocked an insecure redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


OPENER = urllib.request.build_opener(HttpsOnlyRedirects)


def http_get(url, headers=None, body=None):
    if not url.startswith("https://"):
        raise SetupNeeded("URLs must start with https://")
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"User-Agent": "coding-widget", "Content-Type": "application/json", **(headers or {})},
    )
    with OPENER.open(request, timeout=20) as response:
        content = response.read(MAX_RESPONSE_BYTES + 1)
    if len(content) > MAX_RESPONSE_BYTES:
        raise RuntimeError("Response was too large")
    return content.decode()


def clean_days(days):
    """Check a {"YYYY-MM-DD": count} calendar and drop the empty days."""
    if not isinstance(days, dict):
        raise RuntimeError("Calendar data has an unexpected format")
    # Calendars may use a time zone that is already on the next day.
    latest = date.today() + timedelta(days=1)
    for day, count in days.items():
        try:
            valid = date.fromisoformat(day) <= latest and type(count) is int and count >= 0
        except ValueError:
            valid = False
        if not valid:
            raise RuntimeError("Calendar data has an unexpected format")
    return {day: count for day, count in days.items() if count}


def setting(config, key):
    value = config.get(key, "")
    if not value or value.startswith("your-"):
        raise SetupNeeded(f"Set {key} in config.json")
    return value


def fetch_claude(config):
    # Asks the installed Claude Code for plan usage. It uses its own login and
    # makes no model call. The request is experimental and may change.
    path = os.pathsep.join([
        str(Path.home() / ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin", os.environ.get("PATH", ""),
    ])
    binary = shutil.which("claude", path=path)
    if not binary:
        raise SetupNeeded("Install Claude Code and log in")
    requests = "".join(
        json.dumps({"type": "control_request", "request_id": name, "request": {"subtype": name}}) + "\n"
        for name in ("initialize", "get_usage")
    )
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        [binary, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
         "--no-session-persistence", "--strict-mcp-config", "--setting-sources", ""],
        input=requests, capture_output=True, text=True, timeout=40,
        cwd=str(CACHE.parent), env={**os.environ, "PATH": path},
    )
    for line in result.stdout.splitlines():
        try:
            response = json.loads(line).get("response") or {}
        except ValueError:
            continue
        if response.get("request_id") != "get_usage":
            continue
        limits = (response.get("response") or {}).get("rate_limits")
        if not limits:
            raise RuntimeError("Claude returned no plan limits; run claude and check /usage")
        labels = {"five_hour": "5-hour", "seven_day": "Weekly",
                  "seven_day_opus": "Weekly Opus", "seven_day_sonnet": "Weekly Sonnet"}
        return {"windows": [
            {"label": label, "percent": limits[key]["utilization"], "resets_at": limits[key]["resets_at"]}
            for key, label in labels.items() if limits.get(key)
        ]}
    raise RuntimeError("Claude Code did not report usage")


def current_streak(active_days, today):
    """Count the days in a row up to today, or up to yesterday if today has none yet."""
    day = today if today in active_days else today - timedelta(days=1)
    streak = 0
    while day in active_days:
        streak += 1
        day -= timedelta(days=1)
    return streak


def fetch_leetcode(config):
    query = """query($u: String!, $lastYear: Int!) {
      allQuestionsCount { difficulty count }
      matchedUser(username: $u) { 
        submitStatsGlobal { acSubmissionNum { difficulty count } }
        userCalendar { streak submissionCalendar }
        lastYear: userCalendar(year: $lastYear) { submissionCalendar }
      }
    }"""
    today = datetime.now(timezone.utc).date()  # LeetCode's days are in UTC.
    data = json.loads(http_get(
        "https://leetcode.com/graphql", {"Referer": "https://leetcode.com"},
        {"query": query, "variables": {"u": setting(config, "leetcode_username"), "lastYear": today.year - 1}},
    ))["data"]
    if not data["matchedUser"]:
        raise SetupNeeded("LeetCode username not found")
    totals = {row["difficulty"]: int(row["count"]) for row in data["allQuestionsCount"]}
    solved = data["matchedUser"]["submitStatsGlobal"]["acSubmissionNum"]
    # Last year is included so that a streak carries on through New Year.
    calendars = [data["matchedUser"][key]["submissionCalendar"] for key in ("userCalendar", "lastYear")]
    active_days = {datetime.fromtimestamp(int(day), timezone.utc).date()
                   for calendar in calendars for day, count in json.loads(calendar or "{}").items() if count}
    streak = current_streak(active_days, today)
    return {
        "solved": {row["difficulty"]: int(row["count"]) for row in solved},
        "totals": totals,
        # LeetCode's own "streak" is the longest one, not the current one.
        "streak": {"current": streak, "longest": max(streak, int(data["matchedUser"]["userCalendar"]["streak"]))},
    }


class GitHubCalendar(HTMLParser):
    """Reads GitHub's public calendar: day cells plus a tooltip for each one."""

    def __init__(self):
        super().__init__()
        self.dates, self.days, self.cell = {}, {}, None

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        if tag == "td" and attributes.get("data-date"):
            self.dates[attributes.get("id")] = attributes["data-date"]
        elif tag == "tool-tip":
            self.cell = attributes.get("for")

    def handle_endtag(self, tag):
        if tag == "tool-tip":
            self.cell = None

    def handle_data(self, text):
        match = re.match(r"\s*(No|[\d,]+) contributions?\b", text)
        if match and self.cell in self.dates:
            count = match.group(1)
            self.days[self.dates[self.cell]] = 0 if count == "No" else int(count.replace(",", ""))


def fetch_github(config):
    username = urllib.parse.quote(setting(config, "github_username"), safe="")
    calendar = GitHubCalendar()
    calendar.feed(http_get(f"https://github.com/users/{username}/contributions"))
    # Without this, a page redesign would look like a year of no activity.
    if not calendar.dates or len(calendar.days) != len(calendar.dates):
        raise RuntimeError("GitHub's calendar page has changed")
    return {"days": clean_days(calendar.days)}


def fetch_gitlab(config):
    username = urllib.parse.quote(setting(config, "gitlab_username"), safe="")
    base = config.get("gitlab_url", "https://gitlab.com").rstrip("/")
    return {"days": clean_days(json.loads(http_get(f"{base}/users/{username}/calendar.json")))}


# name: (function, refresh interval in seconds)
SOURCES = {
    "claude": (fetch_claude, 300),
    "leetcode": (fetch_leetcode, 900),
    "github": (fetch_github, 900),
    "gitlab": (fetch_gitlab, 900),
}


def describe(error):
    if isinstance(error, urllib.error.HTTPError):
        return "Username not found" if error.code == 404 else f"HTTP {error.code}"
    if isinstance(error, urllib.error.URLError):
        return "Offline or unreachable"
    if isinstance(error, (SetupNeeded, RuntimeError)):
        return str(error)
    return f"Unexpected response ({type(error).__name__})"


def refresh(name, entry, config, force):
    fetch, interval = SOURCES[name]
    now = time.time()
    wait = RETRY_SECONDS if entry.get("error") else interval
    if not force and now - entry.get("attempted_at", 0) < wait:
        return entry
    try:
        return {"data": fetch(config), "updated_at": now, "attempted_at": now, "error": None}
    except Exception as error:  # one broken source must not blank the others
        return {**entry, "attempted_at": now, "error": describe(error)}


def main():
    force = "--force" in sys.argv
    wanted = [name for name in SOURCES if name in sys.argv[1:]] or list(SOURCES)
    try:
        config = json.loads((ROOT / "config.json").read_text())
    except FileNotFoundError:
        config = {}
    try:
        cache = json.loads(CACHE.read_text())
    except (FileNotFoundError, ValueError):
        cache = {}
    # Changing config.json invalidates everything cached for the old accounts.
    if cache.get("config") != config:
        cache = {"config": config}
    with ThreadPoolExecutor() as pool:
        jobs = {name: pool.submit(refresh, name, cache.get(name, {}), config, force) for name in wanted}
        result = {name: job.result() for name, job in jobs.items()}
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    temporary = CACHE.with_suffix(f".{os.getpid()}.tmp")
    temporary.write_text(json.dumps({**cache, "config": config, **result}))
    temporary.replace(CACHE)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
