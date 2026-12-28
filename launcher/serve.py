"""Run the Cargo360 API and serve the built frontend (frontend/dist) on one port.

Started by cargo360.exe with the backend venv's python; replaces nginx for local use.
"""

import sys
from pathlib import Path

from starlette.exceptions import HTTPException
from starlette.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

import uvicorn  # noqa: E402

from app.main import app  # noqa: E402


class SPAStaticFiles(StaticFiles):
    """Unknown paths fall back to index.html so client-side routes survive a reload."""

    async def get_response(self, path, scope):
        try:
            response = await super().get_response(path, scope)
        except HTTPException as e:
            if e.status_code != 404:
                raise
            response = await super().get_response("index.html", scope)
        # index.html must be revalidated, or a plain reload keeps the previous build's JS
        # (assets/ files are content-hashed, so they can stay cached).
        if response.media_type == "text/html":
            response.headers["Cache-Control"] = "no-cache"
        return response


app.mount("/", SPAStaticFiles(directory=ROOT / "frontend" / "dist", html=True), name="spa")

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[1]) if len(sys.argv) > 1 else 8000)
