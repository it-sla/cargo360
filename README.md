# Cargo360

Internal air-cargo app: FastAPI + PostgreSQL backend, React frontend.

- Development: `docker compose up -d db`, then run `backend/` and `frontend/`.
- Production: copy `.env.prod.example` to `.env`, fill it in, `docker compose up -d --build`.
- Tests: `pytest -q` in `backend/`, `npm run build` in `frontend/`.
