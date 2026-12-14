# PINORA Backend

FastAPI backend for PINORA, an online cosmetics store. It uses Supabase PostgreSQL for application data, Supabase Storage for product media, and n8n for order automation, Telegram coordination, and knowledge-based customer support.

## Features

- Product catalog with variants, inventory, and prices in toman
- Customer accounts, carts, authenticated checkout, and order tracking
- Admin workflows for order decisions, catalog management, site content, and review moderation
- Product photo and video uploads to Supabase Storage
- Customer support backed by a searchable FAQ knowledge base

## Run locally

Use Python 3.11+ and a development Supabase PostgreSQL database. Apply the numbered SQL files in [migrations/](migrations/) in order to a compatible development database. The migrations assume the Supabase Auth and Storage schemas and may require a database role with migration privileges.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

In `.env`, set `DATABASE_URL` and a private `BACKEND_API_KEY`. Configure the Supabase and n8n variables there for the integrations you plan to use. Keep the environment file outside version control.

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

- Health check at `http://127.0.0.1:8000/health`
- API documentation at `http://127.0.0.1:8000/docs`

This repository contains the backend. The storefront build and published n8n workflows are deployed separately. The live smoke scripts in [tests/](tests/) require an explicitly configured test environment and may create temporary records.
## Storefront source

The React storefront and admin UI are in `frontend-v0/`. Run `npm ci` and `npm run build` there to produce `frontend-v0/dist/`. To serve the built storefront through FastAPI, place the contents of that directory in `store-dist/` at the repository root. The storefront is served at `/store/`.

Importable n8n definitions and setup instructions are in [workflows](workflows/README.md).
