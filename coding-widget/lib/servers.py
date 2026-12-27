#!/usr/bin/python3
"""Print the development servers running on this Mac as JSON, grouped by project.

A program counts when it is waiting for connections, was started from inside a project
folder, and is not part of an installed app, macOS or an editor extension. Docker
containers count when they publish a port. Nothing leaves this Mac, and command lines
are only used to recognize tools, never printed, because they can contain secrets.
"""
import json
import os
import re
import shutil
import subprocess
import time
import urllib.parse
from pathlib import Path

HOME = Path.home()
MARKERS = (
    "package.json", "pyproject.toml", "requirements.txt", "manage.py", "go.mod", "Cargo.toml", "Gemfile",
    "composer.json", "mix.exs", "deno.json", "pom.xml", "build.gradle", "build.gradle.kts", "Tiltfile",
    "compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml",
)
# Installed software lives here, even when its folder happens to be a git repository.
SYSTEM_FOLDERS = ("/System/", "/Library/", "/Applications/", "/opt/", "/usr/", "/bin/", "/sbin/", f"{HOME}/Library/")
SYSTEM_PROGRAMS = ("/System/", "/usr/libexec/", "/usr/sbin/", "/sbin/")
# Developer tools that open a port of their own but are not servers someone started.
IGNORED_PROGRAMS = {"claude", "codex", "ssh", "adb", "gopls", "rust-analyzer", "watchman", "ollama"}
# The first match wins, so tools come before the languages they run on.
KINDS = [(name, re.compile(pattern)) for name, pattern in (
    ("Storybook", r"\bstorybook\b"), ("Next.js", r"\bnext-server\b|/next\b"), ("Nuxt", r"/nuxt?\b|\bnuxi\b"),
    ("Astro", r"/astro\b"), ("Remix", r"/remix\b"), ("Angular", r"/ng\b"), ("Expo", r"/expo\b"),
    ("Create React App", r"\breact-scripts\b"), ("Webpack", r"\bwebpack"), ("Parcel", r"/parcel\b"),
    ("Vite", r"/vite\b"), ("Django", r"\bmanage\.py\b"), ("Uvicorn", r"\buvicorn\b"),
    ("Gunicorn", r"\bgunicorn\b"), ("Flask", r"\bflask\b"), ("Jupyter", r"\bjupyter"),
    ("Python file server", r"-m http\.server\b"), ("Rails", r"\bpuma\b|/rails\b"), ("PHP", r"\bphp\b.* -S "),
)]
PROGRAMS = {"node": "Node", "bun": "Bun", "deno": "Deno", "python": "Python", "ruby": "Ruby", "php": "PHP",
            "java": "Java", "tilt": "Tilt", "kubectl": "Kubernetes", "hugo": "Hugo"}
# Databases, queues and Kubernetes: a browser cannot open these.
NOT_WEB = {1433, 2379, 3306, 4222, 5432, 5672, 6379, 6443, 9042, 9092, 11211, 27017}
DEBUGGER_PORTS = range(9229, 9240)
SECONDS = {"second": 1, "minute": 60, "hour": 3600, "day": 86400, "week": 604800, "month": 2592000, "year": 31536000}


def output(*command):
    # lsof reports failure when only some of the programs could be read.
    return subprocess.run(command, capture_output=True, text=True, errors="replace", timeout=8).stdout


def listening_ports():
    ports, pid = {}, None
    for line in output("/usr/sbin/lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn").splitlines():
        if line[0] == "p":
            pid = int(line[1:])
        elif line[0] == "n" and line.rpartition(":")[2].isdigit():
            ports.setdefault(pid, set()).add(int(line.rpartition(":")[2]))
    return ports


def programs_and_folders(pids):
    programs, folders, pid, kind = {}, {}, None, None
    listing = output("/usr/sbin/lsof", "-nP", "-a", "-p", ",".join(map(str, pids)), "-d", "cwd,txt", "-Fpfn")
    for line in listing.splitlines():
        if line[0] == "p":
            pid = int(line[1:])
        elif line[0] == "f":
            kind = line[1:]
        elif line[0] == "n":
            # The first "txt" file is the program; the rest are its libraries.
            (folders if kind == "cwd" else programs).setdefault(pid, line[1:])
    return programs, folders


def processes():
    """{pid: (parent pid, seconds running, command line)}"""
    table = {}
    for line in output("/bin/ps", "-axwwo", "pid=,ppid=,etime=,args=").splitlines():
        fields = line.split(None, 3)
        if len(fields) < 4:
            continue
        days, _, clock = fields[2].rpartition("-")
        seconds = 0
        for part in clock.split(":"):
            seconds = seconds * 60 + int(part)
        table[int(fields[0])] = (int(fields[1]), seconds + int(days or 0) * 86400, fields[3])
    return table


def project_root(folder):
    """The git repository around a folder, or else the nearest folder that looks like a project."""
    path = Path(folder)
    if not folder or f"{path}/".startswith(SYSTEM_FOLDERS):
        return None
    if HOME in path.parents and path.relative_to(HOME).parts[0].startswith("."):
        return None
    nearest = None
    for candidate in (path, *path.parents):
        if candidate == HOME or candidate == Path("/"):
            break
        if (candidate / ".git").exists():
            return candidate
        if not nearest and any((candidate / marker).exists() for marker in MARKERS):
            nearest = candidate
    return nearest


def is_app(program, arguments):
    if program.startswith(SYSTEM_PROGRAMS) or Path(program).name in IGNORED_PROGRAMS:
        return True
    # Apple's and python.org's Python are packaged like an app but are not one.
    if ".app/Contents/" in program and "/Python.app/" not in program:
        return True
    return bool(re.search(r"/\.[\w-]+/extensions/|\.app/Contents/Resources/", f"{program} {arguments}"))


def kind_of(program, arguments):
    for name, pattern in KINDS:
        if pattern.search(arguments):
            return name
    name = Path(program).name
    return PROGRAMS.get(re.sub(r"[\d.]+$", "", name.lower()), name)


def local_url(port, link=""):
    # The widget hands this address to a shell command, so only plain ones are allowed.
    if port in NOT_WEB:
        return None
    return link if re.fullmatch(r"http://localhost:%d(/[\w./-]*)?" % port, link) else f"http://localhost:{port}"


def tilt_links(program, ports, arguments):
    """{port: (resource name, address)} from the running Tilt, through its own command."""
    match = re.search(r"--port[= ](\d+)", arguments)
    page = int(match.group(1)) if match else 10350
    if page not in ports:
        return {}
    links = {page: ("Tilt", f"http://localhost:{page}")}
    try:
        listing = output(program, "get", "uiresources", "--port", str(page), "-o", "json")
        for resource in json.loads(listing)["items"]:
            for link in (resource.get("status") or {}).get("endpointLinks") or []:
                address = urllib.parse.urlsplit(link["url"])
                if address.hostname in ("localhost", "127.0.0.1") and address.port:
                    links.setdefault(address.port, (resource["metadata"]["name"], link["url"].rstrip("/")))
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError, AttributeError):
        pass  # Still starting, or a different version: the ports are listed without names.
    return links


def published_ports(text):
    """{port on this Mac: port in the container} from "0.0.0.0:8000-8001->80-81/tcp, ..."."""
    ports = {}
    for first, last, inside in re.findall(r":(\d+)(?:-(\d+))?->(\d+)(?:-\d+)?/tcp", text):
        for offset in range(int(last or first) - int(first) + 1):
            ports[int(first) + offset] = int(inside) + offset
    return ports


def container_age(status):
    match = re.match(r"Up (?:About )?(\d+|an?) (second|minute|hour|day|week|month|year)", status)
    if not match:
        return 0
    return (int(match.group(1)) if match.group(1).isdigit() else 1) * SECONDS[match.group(2)]


def containers():
    path = os.pathsep.join([f"{HOME}/.docker/bin", f"{HOME}/.orbstack/bin", "/opt/homebrew/bin", "/usr/local/bin",
                            os.environ.get("PATH", "")])
    docker = shutil.which("docker", path=path)
    if not docker:
        return []
    labels = ("com.docker.compose.project", "com.docker.compose.service", "com.docker.compose.project.working_dir",
              "k3d.cluster", "k3d.role")
    fields = ["{{.Names}}", "{{.Ports}}", "{{.Status}}", "{{.Networks}}"] + ['{{.Label "%s"}}' % x for x in labels]
    names = ("name", "ports", "status", "networks", "compose", "service", "folder", "cluster", "role")
    rows = output(docker, "ps", "--no-trunc", "--format", "\t".join(fields)).splitlines()
    return [dict(zip(names, row.split("\t"))) for row in rows if row.count("\t") == len(names) - 1]


def find_projects():
    ports = listening_ports()
    if not ports:
        return []
    table = processes()
    programs, folders = programs_and_folders(ports)
    projects = {}

    # Docker holds its containers' ports open, so without one there is nothing to ask it.
    # Asking anyway could wake Docker Desktop when it is saving power.
    uses_docker = any(re.search(r"docker|orbstack|lima|/ssh$", p, re.I) for p in programs.values())
    running = containers() if uses_docker else []
    clusters = {c["cluster"] for c in running if c["cluster"] and c["role"] == "server"}

    def add(root, name, age, server):
        # Everything in a folder named after a running k3d cluster belongs to that cluster.
        cluster = next((c for c in clusters if root and c in root.parts), None)
        key = f"k3d:{cluster}" if cluster else str(root or name)
        project = projects.setdefault(key, {"id": key, "name": cluster or name, "seconds": 0, "servers": []})
        project["seconds"] = max(project["seconds"], age)
        project["servers"].append(server)

    def tilt_above(pid):
        while pid in table and pid > 1:
            if Path(programs.get(pid, "")).name == "tilt":
                return pid
            pid = table[pid][0]
        return None

    tilts = {pid: tilt_links(programs[pid], ports[pid], table[pid][2])
             for pid in ports if pid in table and Path(programs.get(pid, "")).name == "tilt"}

    for pid, open_ports in ports.items():
        if pid not in table or pid not in programs:
            continue
        _, age, arguments = table[pid]
        if is_app(programs[pid], arguments):
            continue
        tilt = tilt_above(pid)
        folder = folders.get(pid, "")
        # What Tilt starts belongs to Tilt's project, even from a neighboring folder.
        root = project_root(folders.get(tilt, "") if tilt else folder)
        if not root:
            continue
        kind = kind_of(programs[pid], arguments)
        for port in open_ports:
            if port in DEBUGGER_PORTS:
                continue
            name, link = tilts.get(tilt, {}).get(port, (None, ""))
            if kind == "Tilt" and not name and port >= 49152:
                continue  # Tilt's own internal port.
            if not name and not tilt and Path(folder) != root:
                name = Path(folder).name
            shown = "Kubernetes" if kind == "Tilt" and name != "Tilt" else kind
            add(root, root.name, age, {
                "name": name or shown, "kind": shown if name and name != shown else None,
                "port": port, "url": local_url(port, link),
            })

    published = {c["compose"] for c in running if c["compose"] and published_ports(c["ports"])}
    for c in running:
        inner = published_ports(c["ports"])
        root, project, name, age = None, c["name"], c["name"], container_age(c["status"])
        if c["role"]:  # k3d's own containers
            project = c["cluster"] or next((n for n in clusters if f"k3d-{n}" in c["networks"].split(",")), None)
            name = {"loadbalancer": "Kubernetes API", "registry": "Image registry"}.get(c["role"])
            # A registry stays on after its cluster stops; alone it serves nothing.
            if project not in clusters or not name:
                continue
            root = Path(project)
            if c["role"] == "registry":
                age = 0  # It outlives the cluster, so it says nothing about how long the project has been up.
        elif c["compose"]:
            if c["compose"] not in published:
                continue
            root, project, name = project_root(c["folder"]), c["compose"], c["service"] or c["name"]
            project = root.name if root else project
        elif not inner:
            continue
        for port, inside in inner.items():
            web = inside not in NOT_WEB and c["role"] != "registry"
            add(root, project, age, {"name": name, "kind": "Docker", "port": port, "url": local_url(port) if web else None})
        if not inner:
            add(root, project, age, {"name": name, "kind": "Docker", "port": None, "url": None})

    for project in projects.values():
        project["servers"].sort(key=lambda s: (s["port"] is None, s["port"] or 0, s["name"]))
    return sorted(projects.values(), key=lambda p: p["name"].lower())


def main():
    try:
        result = {"data": {"projects": find_projects()}, "updated_at": time.time(), "error": None}
    except (OSError, subprocess.SubprocessError, ValueError) as error:
        result = {"error": f"Could not list servers ({type(error).__name__})"}
    print(json.dumps(result))


if __name__ == "__main__":
    main()
