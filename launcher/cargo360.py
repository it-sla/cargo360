"""cargo360.exe: one-click local start. Database (Docker container cargo360-db) + migrations +
API/UI, then opens the browser. Starting it again replaces the copy that is already running.

Stdlib only so PyInstaller packs it small. Must sit in the project root (next to backend/, frontend/).
Rebuild: backend/.venv/Scripts/pyinstaller --onefile --console --name cargo360 launcher/cargo360.py
Closing the window stops the app; the database keeps running in Docker.
"""

import os
import shutil
import socket
import subprocess
import sys
import time
import webbrowser
from pathlib import Path

ROOT = Path(sys.executable if getattr(sys, "frozen", False) else __file__).resolve().parent
if not (ROOT / "backend").is_dir():  # running the .py from launcher/
    ROOT = ROOT.parent

PY = ROOT / "backend" / ".venv" / "Scripts" / "python.exe"
SERVE = ROOT / "launcher" / "serve.py"
DB_CONTAINER = "cargo360-db"  # the database backend/.env points at
APP_PORT = 8000
DOCKER_DIR = Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Docker" / "Docker"
DOCKER = shutil.which("docker") or str(DOCKER_DIR / "resources" / "bin" / "docker.exe")


def port_open(port: int) -> bool:
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) == 0


def docker(*args: str) -> subprocess.CompletedProcess:
    try:
        return subprocess.run([DOCKER, *args], capture_output=True, text=True, timeout=30)
    except subprocess.TimeoutExpired:  # Docker Desktop still booting
        return subprocess.CompletedProcess(args, 1, "", "timeout")


def start_database() -> None:
    print("Starting database...")
    if docker("info").returncode != 0:
        print("Docker is off. Starting Docker Desktop, this can take a minute or two...")
        subprocess.Popen([DOCKER_DIR / "Docker Desktop.exe"])
    deadline = time.monotonic() + 240
    while time.monotonic() < deadline:
        started = docker("start", DB_CONTAINER)  # does nothing if it is already running
        if "No such container" in started.stderr:
            raise RuntimeError(f"The database container {DB_CONTAINER} does not exist in Docker.")
        if started.returncode == 0 and docker("exec", DB_CONTAINER, "pg_isready").returncode == 0:
            return
        time.sleep(2)
    raise RuntimeError("The database did not start. Open Docker Desktop, wait until it is running, then try again.")


def stop_running_copy() -> None:
    """Only processes running this project's serve.py are stopped, never another program."""
    if not port_open(APP_PORT):
        return
    print("Cargo360 is already running. Replacing it with the current version...")
    query = (
        "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | "
        f"Where-Object {{ $_.CommandLine -like '*{SERVE}*' }} | ForEach-Object {{ $_.ProcessId }}"
    )
    found = subprocess.run(["powershell", "-NoProfile", "-Command", query], capture_output=True, text=True)
    for pid in found.stdout.split():
        subprocess.run(["taskkill", "/F", "/PID", pid], capture_output=True)
    for _ in range(20):
        if not port_open(APP_PORT):
            return
        time.sleep(0.5)
    raise RuntimeError(f"Port {APP_PORT} is used by another program. Close it and try again.")


def main() -> None:
    start_database()
    stop_running_copy()
    print("Applying migrations...")
    subprocess.run([PY, "-m", "alembic", "upgrade", "head"], cwd=ROOT / "backend", check=True)

    server = subprocess.Popen([PY, SERVE, str(APP_PORT)], cwd=ROOT / "backend")
    try:
        for _ in range(120):
            if port_open(APP_PORT):
                break
            if server.poll() is not None:
                raise RuntimeError("Cargo360 could not start. The reason is in the lines above.")
            time.sleep(0.5)
        else:
            raise RuntimeError("Cargo360 took too long to start.")
        url = f"http://localhost:{APP_PORT}"
        print(f"\nCargo360 running at {url}  (close this window to stop)\n")
        webbrowser.open(url)
        server.wait()
    except KeyboardInterrupt:
        pass
    finally:
        server.terminate()


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # keep the console open so the user can read the error
        print(f"\nERROR: {e}")
        input("Press Enter to close...")
