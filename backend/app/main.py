from fastapi import Depends, FastAPI

from app.deps import get_current_user
from app.errors import register_handlers
from app.routers import (
    auth,
    calc,
    charge_defaults,
    customer_merge,
    follow_ups,
    hawbs,
    import_issues,
    importer,
    inquiries,
    marking,
    masters,
    mawbs,
    notifications,
    quotes,
    reports,
    targets,
    users,
)
from app.routers import (
    settings as settings_router,
)

API = "/api/v1"

app = FastAPI(title="Cargo360 API")
register_handlers(app)


@app.get(f"{API}/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# Every router needs a valid token, except /health above and /auth/login (see routers/auth.py).
protected = [Depends(get_current_user)]
app.include_router(auth.router, prefix=API)
app.include_router(users.router, prefix=API, dependencies=protected)
app.include_router(mawbs.router, prefix=API, dependencies=protected)
app.include_router(hawbs.router, prefix=API, dependencies=protected)
app.include_router(calc.router, prefix=API, dependencies=protected)
app.include_router(quotes.router, prefix=API, dependencies=protected)
app.include_router(marking.router, prefix=API, dependencies=protected)
app.include_router(inquiries.router, prefix=API, dependencies=protected)
app.include_router(targets.router, prefix=API, dependencies=protected)
app.include_router(reports.router, prefix=API, dependencies=protected)
app.include_router(notifications.router, prefix=API, dependencies=protected)
app.include_router(charge_defaults.router, prefix=API, dependencies=protected)
app.include_router(settings_router.router, prefix=API, dependencies=protected)
app.include_router(importer.router, prefix=API, dependencies=protected)
app.include_router(import_issues.router, prefix=API, dependencies=protected)
app.include_router(customer_merge.router, prefix=API, dependencies=protected)
app.include_router(follow_ups.router, prefix=API, dependencies=protected)
for router in masters.routers:
    app.include_router(router, prefix=API, dependencies=protected)
