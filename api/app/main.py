import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import accounts, auth, dashboard, entries, errors, speech, users
from .errors import not_found


@asynccontextmanager
async def lifespan(_: FastAPI):
    auth.ensure_admin()
    yield


app = FastAPI(title="CenturyCash", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
errors.install(app)
for module in (auth, accounts, users, speech, entries, dashboard):
    app.include_router(module.router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# In production the same service also serves the built web app.
WEB = Path(os.environ.get("WEB_DIST", "missing"))
if WEB.is_dir():
    app.mount("/assets", StaticFiles(directory=WEB / "assets"))

    @app.get("/{path:path}")
    def web_app(path: str) -> FileResponse:
        if path.startswith("api/"):
            raise not_found()
        file = (WEB / path).resolve()
        if path and file.is_file() and file.is_relative_to(WEB.resolve()):
            return FileResponse(file)
        # The page itself is never cached, so a new release shows at once.
        return FileResponse(WEB / "index.html", headers={"Cache-Control": "no-cache"})
