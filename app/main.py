from __future__ import annotations

import hashlib
import json
import os
import secrets
from asyncio import Semaphore
from contextlib import asynccontextmanager, contextmanager, nullcontext
from datetime import datetime, timezone
from typing import Annotated, Any, Literal

import psycopg
from dotenv import load_dotenv
from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, Query, Request, Security, status
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.encoders import jsonable_encoder
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from pathlib import Path
from fastapi.security import APIKeyHeader, HTTPBasic, HTTPBasicCredentials
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, model_validator
from psycopg.errors import UniqueViolation
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool, PoolTimeout

from .admin_panel import render_accounts, render_faqs, render_incidents, render_members, render_order_report, render_orders, render_product_copy, render_site_content
from .admin_applications import router as admin_applications_router
from .admin_passwords import verify_panel_password
from .admin_workflows import PanelWorkflow, request_admin_workflow, start_admin_workflow
from .customer_auth import account_pages, dummy_password_hash, router as customer_auth_router, static_root
from .customer_email_verification import router as customer_email_verification_router
from .shop_checkout import CheckoutCustomer, router as checkout_router
from .shop_support import router as support_router
from .product_media import FILE_TYPES, storage_settings, upload_media
from .panel_telegram_sync import trigger_panel_sync

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "")
MONEY_UNIT = "TOMAN"
API_KEY_HEADER = APIKeyHeader(name="X-API-Key", auto_error=False)
ADMIN_LOGIN = HTTPBasic(realm="PINORA Admin", auto_error=False)

ProductId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
OrderCode = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class Customer(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=160)
    phone: str = Field(min_length=1, max_length=40)
    address: str = Field(min_length=1, max_length=1000)


class VariantCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    variantId: ProductId
    sku: str = Field(min_length=1, max_length=100)
    color: str | None = Field(default=None, max_length=80)
    attributes: dict[str, Any] = Field(default_factory=dict)
    unitPriceToman: int = Field(ge=0, le=9_000_000_000)
    stock: int = Field(ge=0, le=2_000_000_000)
    active: bool = True


class ProductCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    productId: ProductId
    name: str = Field(min_length=1, max_length=200)
    brand: str | None = Field(default=None, max_length=120)
    category: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=5000)
    createdByAdmin: str | None = Field(default=None, max_length=160)
    active: bool = True
    variants: list[VariantCreate] = Field(min_length=1, max_length=100)


class ProductUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=200)
    brand: str | None = Field(default=None, max_length=120)
    category: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=5000)
    active: bool


class VariantUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    sku: str = Field(min_length=1, max_length=100)
    color: str | None = Field(default=None, max_length=80)
    attributes: dict[str, Any] = Field(default_factory=dict)
    unitPriceToman: int = Field(ge=0, le=9_000_000_000)
    stock: int = Field(ge=0, le=2_000_000_000)
    active: bool


class OrderLineInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    variantId: ProductId | None = None
    productId: ProductId | None = None
    quantity: int = Field(gt=0, le=10000)

    @model_validator(mode="after")
    def require_product_reference(self) -> OrderLineInput:
        if self.variantId is None and self.productId is None:
            raise ValueError("Each order item needs variantId or productId.")
        return self


class OrderCreate(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    orderCode: OrderCode
    customer: Customer
    items: list[OrderLineInput] = Field(min_length=1, max_length=100)
    submittedAmount: int | None = Field(default=None, ge=0, le=2**63 - 1)


class OrderDecision(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    decision: Literal["approve", "reject"]
    adminId: str = Field(min_length=1, max_length=120)
    adminName: str = Field(min_length=1, max_length=160)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.panel_pool = None
    if not DATABASE_URL:
        yield
        return

    initialize_database()
    with ConnectionPool(
        DATABASE_URL,
        kwargs={"row_factory": dict_row, "connect_timeout": 5, "prepare_threshold": None},
        min_size=1,
        max_size=4,
        timeout=5,
        check=ConnectionPool.check_connection,
        open=False,
    ) as pool:
        app.state.panel_pool = pool
        yield


@contextmanager
def panel_connection(request: Request):
    pool = request.app.state.panel_pool
    if pool is None:
        raise HTTPException(status_code=503, detail={"code": "DATABASE_NOT_CONFIGURED"})
    try:
        with pool.connection() as conn:
            yield conn
    except (PoolTimeout, psycopg.OperationalError) as exc:
        raise HTTPException(status_code=503, detail={"code": "DATABASE_UNAVAILABLE"}) from exc


app = FastAPI(
    title="PINORA Shop API",
    version="0.2.0",
    description="Relational product, variant, inventory, and order API for n8n workflows.",
    lifespan=lifespan,
)
app.include_router(customer_auth_router)
app.include_router(customer_email_verification_router)
app.include_router(account_pages)
app.include_router(checkout_router)
app.include_router(support_router)
app.include_router(admin_applications_router)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    path = request.url.path.rstrip("/")
    if request.method == "POST" and path.startswith(("/admin/apply", "/auth/", "/checkout/")):
        errors = [{key: error[key] for key in ("loc", "type", "msg")} for error in exc.errors()]
        return JSONResponse(status_code=422, content={"detail": errors}, headers={"Cache-Control": "no-store"})
    return await request_validation_exception_handler(request, exc)


def connection() -> psycopg.Connection[dict[str, Any]]:
    if not DATABASE_URL:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "DATABASE_NOT_CONFIGURED", "message": "DATABASE_URL is not configured."},
        )
    try:
        return psycopg.connect(DATABASE_URL, row_factory=dict_row, connect_timeout=5)
    except psycopg.OperationalError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "DATABASE_UNAVAILABLE", "message": "The database is unavailable."},
        ) from exc


def table_columns(conn: psycopg.Connection[dict[str, Any]], table_name: str) -> set[str]:
    rows = conn.execute(
        """
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = %s
        """,
        (table_name,),
    ).fetchall()
    return {row["column_name"] for row in rows}


def initialize_database() -> None:
    with connection() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(624835101)")
        old_products = "unit_price" in table_columns(conn, "products")
        old_orders = "items" in table_columns(conn, "orders")
        if old_products or old_orders:
            raise RuntimeError("Migrate the legacy product/order tables before starting the API.")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS products (
                id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                product_id TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                brand TEXT,
                category TEXT,
                description TEXT,
                created_by_admin TEXT,
                active BOOLEAN NOT NULL DEFAULT TRUE,
                created_at TIMESTAMPTZ NOT NULL,
                updated_at TIMESTAMPTZ NOT NULL
            )
            """
        )
        if "created_by_admin" not in table_columns(conn, "products"):
            conn.execute("ALTER TABLE products ADD COLUMN IF NOT EXISTS created_by_admin TEXT")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS product_variants (
                id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                variant_id TEXT NOT NULL UNIQUE,
                product_id TEXT NOT NULL REFERENCES products(product_id) ON DELETE RESTRICT,
                sku TEXT NOT NULL UNIQUE,
                color TEXT,
                attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
                unit_price_toman BIGINT NOT NULL CHECK (unit_price_toman >= 0),
                available_stock BIGINT NOT NULL CHECK (available_stock >= 0),
                reserved_stock BIGINT NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
                active BOOLEAN NOT NULL DEFAULT TRUE,
                created_at TIMESTAMPTZ NOT NULL,
                updated_at TIMESTAMPTZ NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS orders (
                id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                order_code TEXT NOT NULL UNIQUE,
                customer JSONB NOT NULL,
                submitted_amount BIGINT CHECK (submitted_amount IS NULL OR submitted_amount >= 0),
                total_amount_toman BIGINT NOT NULL CHECK (total_amount_toman >= 0),
                status TEXT NOT NULL CHECK (status IN ('pending_confirmation', 'approved', 'rejected')),
                request_fingerprint TEXT NOT NULL,
                decision_admin_name TEXT,
                decision_admin_id TEXT,
                decision_source TEXT,
                created_at TIMESTAMPTZ NOT NULL,
                updated_at TIMESTAMPTZ NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS order_items (
                id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
                product_id TEXT NOT NULL REFERENCES products(product_id) ON DELETE RESTRICT,
                variant_id TEXT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
                sku_snapshot TEXT NOT NULL,
                product_name_snapshot TEXT NOT NULL,
                color_snapshot TEXT,
                attributes_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
                unit_price_toman BIGINT NOT NULL CHECK (unit_price_toman >= 0),
                quantity INTEGER NOT NULL CHECK (quantity > 0),
                line_total_toman BIGINT NOT NULL CHECK (line_total_toman >= 0),
                UNIQUE (order_id, variant_id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS order_status_history (
                id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
                old_status TEXT,
                new_status TEXT NOT NULL,
                changed_at TIMESTAMPTZ NOT NULL,
                source TEXT NOT NULL,
                changed_by_admin TEXT,
                changed_by_admin_id TEXT
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS inventory_movements (
                id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                variant_id TEXT NOT NULL REFERENCES product_variants(variant_id) ON DELETE RESTRICT,
                order_id BIGINT REFERENCES orders(id) ON DELETE SET NULL,
                available_delta BIGINT NOT NULL,
                reserved_delta BIGINT NOT NULL,
                reason TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS orders_status_created_id_idx ON orders (status, created_at DESC, id DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS orders_created_id_idx ON orders (created_at DESC, id DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS order_items_variant_idx ON order_items (variant_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS inventory_movements_variant_created_idx ON inventory_movements (variant_id, created_at DESC)")


def require_api_key(api_key: Annotated[str | None, Security(API_KEY_HEADER)]) -> None:
    expected = os.getenv("BACKEND_API_KEY", "")
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "API_KEY_NOT_CONFIGURED", "message": "BACKEND_API_KEY is not configured."},
        )
    if api_key is None or not secrets.compare_digest(api_key.encode(), expected.encode()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_API_KEY", "message": "A valid X-API-Key header is required."},
        )


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def variant_response(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "variantId": row["variant_id"],
        "sku": row["sku"],
        "color": row["color"],
        "attributes": row["attributes"],
        "unitPriceToman": row["unit_price_toman"],
        "currency": MONEY_UNIT,
        "stock": row["available_stock"],
        "reservedStock": row["reserved_stock"],
        "active": row["active"],
    }


def product_responses(
    conn: psycopg.Connection[dict[str, Any]], products: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    if not products:
        return []
    variants_by_product: dict[str, list[dict[str, Any]]] = {}
    for variant in conn.execute(
        """
        SELECT * FROM product_variants
        WHERE product_id = ANY(%s) AND active = TRUE
        ORDER BY sku
        """,
        ([row["product_id"] for row in products],),
    ):
        variants_by_product.setdefault(variant["product_id"], []).append(variant_response(variant))
    return [product_response(row, variants_by_product.get(row["product_id"], [])) for row in products]


def product_response(row: dict[str, Any], variants: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "productId": row["product_id"],
        "name": row["name"],
        "brand": row["brand"],
        "category": row["category"],
        "description": row["description"],
        "marketingCaption": row.get("marketing_caption"),
        "marketingHashtags": row.get("marketing_hashtags") or [],
        "createdByAdmin": row["created_by_admin"],
        "active": row["active"],
        "variants": variants,
        "createdAt": row["created_at"].isoformat(),
        "updatedAt": row["updated_at"].isoformat(),
    }


def order_items_by_order(
    conn: psycopg.Connection[dict[str, Any]], order_ids: list[int]
) -> dict[int, list[dict[str, Any]]]:
    grouped: dict[int, list[dict[str, Any]]] = {}
    if not order_ids:
        return grouped
    for row in conn.execute(
        """
        SELECT * FROM order_items WHERE order_id = ANY(%s)
        ORDER BY order_id, product_name_snapshot, sku_snapshot
        """,
        (order_ids,),
    ):
        grouped.setdefault(row["order_id"], []).append({
            "productId": row["product_id"],
            "variantId": row["variant_id"],
            "sku": row["sku_snapshot"],
            "productName": row["product_name_snapshot"],
            "color": row["color_snapshot"],
            "attributes": row["attributes_snapshot"],
            "unitPriceToman": row["unit_price_toman"],
            "quantity": row["quantity"],
            "lineTotalToman": row["line_total_toman"],
        })
    return grouped


def order_response(
    conn: psycopg.Connection[dict[str, Any]], row: dict[str, Any], *,
    created: bool | None = None, items: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    result = {
        "id": row["id"],
        "orderCode": row["order_code"],
        "customer": row["customer"],
        "items": items if items is not None else order_items_by_order(conn, [row["id"]]).get(row["id"], []),
        "submittedAmount": row["submitted_amount"],
        "totalAmountToman": row["total_amount_toman"],
        "currency": MONEY_UNIT,
        "status": row["status"],
        "createdAt": row["created_at"].isoformat(),
        "updatedAt": row["updated_at"].isoformat(),
    }
    if created is not None:
        result["created"] = created
    if row["submitted_amount"] is not None:
        result["submittedAmountMatches"] = row["submitted_amount"] == row["total_amount_toman"]
    if row.get("decision_admin_name") is not None:
        result["decidedByAdmin"] = row["decision_admin_name"]
    if row.get("decision_source") is not None:
        result["decisionSource"] = row["decision_source"]
    if row.get("shipped_at") is not None:
        result["shippedAt"] = row["shipped_at"].isoformat()
        result["shippedByAdmin"] = row["shipped_by_admin_name"]
    return result


def fingerprint(payload: OrderCreate) -> str:
    normalized = payload.model_dump(mode="json", exclude_none=False)
    encoded = json.dumps(normalized, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def insert_inventory_movement(
    conn: psycopg.Connection[dict[str, Any]],
    *,
    variant_id: str,
    order_id: int | None,
    available_delta: int,
    reserved_delta: int,
    reason: str,
    at: datetime,
) -> None:
    conn.execute(
        """
        INSERT INTO inventory_movements (variant_id, order_id, available_delta, reserved_delta, reason, created_at)
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        (variant_id, order_id, available_delta, reserved_delta, reason, at),
    )


def fetch_active_variant(conn: psycopg.Connection[dict[str, Any]], variant_id: str) -> dict[str, Any] | None:
    return conn.execute(
        """
        SELECT v.*, p.name AS product_name, p.active AS product_active
        FROM product_variants v
        JOIN products p ON p.product_id = v.product_id
        WHERE v.variant_id = %s
        """,
        (variant_id,),
    ).fetchone()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/products")
def list_products() -> list[dict[str, Any]]:
    with connection() as conn:
        rows = conn.execute("SELECT * FROM products WHERE active = TRUE ORDER BY name, product_id").fetchall()
        return product_responses(conn, rows)


@app.get("/products/{product_id}")
def get_product(product_id: str) -> dict[str, Any]:
    with connection() as conn:
        row = conn.execute(
            "SELECT * FROM products WHERE product_id = %s AND active = TRUE", (product_id,)
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail={"code": "PRODUCT_NOT_FOUND", "productId": product_id})
        return product_responses(conn, [row])[0]


@app.post("/products", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_api_key)])
def create_product(product: ProductCreate) -> dict[str, Any]:
    return save_new_product(product)


def save_new_product(product: ProductCreate, db=None) -> dict[str, Any]:
    now = utc_now()
    try:
        with (connection() if db is None else nullcontext(db)) as conn:
            row = conn.execute(
                """
                INSERT INTO products (product_id, name, brand, category, description, created_by_admin, active, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING *
                """,
                (
                    product.productId,
                    product.name,
                    product.brand,
                    product.category,
                    product.description,
                    product.createdByAdmin,
                    product.active,
                    now,
                    now,
                ),
            ).fetchone()
            for variant in product.variants:
                conn.execute(
                    """
                    INSERT INTO product_variants (
                        variant_id, product_id, sku, color, attributes, unit_price_toman,
                        available_stock, reserved_stock, active, created_at, updated_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, 0, %s, %s, %s)
                    """,
                    (
                        variant.variantId,
                        product.productId,
                        variant.sku,
                        variant.color,
                        Jsonb(variant.attributes),
                        variant.unitPriceToman,
                        variant.stock,
                        variant.active,
                        now,
                        now,
                    ),
                )
                if variant.stock:
                    insert_inventory_movement(
                        conn,
                        variant_id=variant.variantId,
                        order_id=None,
                        available_delta=variant.stock,
                        reserved_delta=0,
                        reason="initial_stock",
                        at=now,
                    )
            return product_responses(conn, [row])[0]
    except UniqueViolation as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "PRODUCT_OR_SKU_ALREADY_EXISTS", "message": "The productId or a variant SKU already exists."},
        ) from exc


@app.put("/products/{product_id}", dependencies=[Depends(require_api_key)])
def update_product(product_id: str, product: ProductUpdate) -> dict[str, Any]:
    with connection() as conn:
        row = conn.execute(
            """
            UPDATE products
            SET name = %s, brand = %s, category = %s, description = %s,
                active = %s, updated_at = %s
            WHERE product_id = %s
            RETURNING *
            """,
            (product.name, product.brand, product.category, product.description, product.active, utc_now(), product_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail={"code": "PRODUCT_NOT_FOUND", "productId": product_id})
        return product_responses(conn, [row])[0]


@app.post("/products/{product_id}/variants", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_api_key)])
def add_product_variant(product_id: str, variant: VariantCreate) -> dict[str, Any]:
    now = utc_now()
    try:
        with connection() as conn:
            product = conn.execute(
                "SELECT product_id FROM products WHERE product_id = %s FOR UPDATE", (product_id,)
            ).fetchone()
            if product is None:
                raise HTTPException(status_code=404, detail={"code": "PRODUCT_NOT_FOUND", "productId": product_id})
            row = conn.execute(
                """
                INSERT INTO product_variants (
                    variant_id, product_id, sku, color, attributes, unit_price_toman,
                    available_stock, reserved_stock, active, created_at, updated_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, 0, %s, %s, %s)
                RETURNING *
                """,
                (
                    variant.variantId,
                    product_id,
                    variant.sku,
                    variant.color,
                    Jsonb(variant.attributes),
                    variant.unitPriceToman,
                    variant.stock,
                    variant.active,
                    now,
                    now,
                ),
            ).fetchone()
            if variant.stock:
                insert_inventory_movement(
                    conn,
                    variant_id=variant.variantId,
                    order_id=None,
                    available_delta=variant.stock,
                    reserved_delta=0,
                    reason="initial_stock",
                    at=now,
                )
            return variant_response(row)
    except UniqueViolation as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "VARIANT_OR_SKU_ALREADY_EXISTS"},
        ) from exc


@app.put("/products/{product_id}/variants/{variant_id}", dependencies=[Depends(require_api_key)])
def update_product_variant(product_id: str, variant_id: str, update: VariantUpdate) -> dict[str, Any]:
    return save_variant(product_id, variant_id, update)


def save_variant(product_id: str, variant_id: str, update: VariantUpdate, db=None) -> dict[str, Any]:
    now = utc_now()
    try:
        with (connection() if db is None else nullcontext(db)) as conn:
            row = conn.execute(
                """
                SELECT * FROM product_variants
                WHERE product_id = %s AND variant_id = %s
                FOR UPDATE
                """,
                (product_id, variant_id),
            ).fetchone()
            if row is None:
                raise HTTPException(status_code=404, detail={"code": "VARIANT_NOT_FOUND", "variantId": variant_id})
            available_delta = update.stock - row["available_stock"]
            updated = conn.execute(
                """
                UPDATE product_variants
                SET sku = %s, color = %s, attributes = %s, unit_price_toman = %s,
                    available_stock = %s, active = %s, updated_at = %s
                WHERE variant_id = %s
                RETURNING *
                """,
                (
                    update.sku,
                    update.color,
                    Jsonb(update.attributes),
                    update.unitPriceToman,
                    update.stock,
                    update.active,
                    now,
                    variant_id,
                ),
            ).fetchone()
            if available_delta:
                insert_inventory_movement(
                    conn,
                    variant_id=variant_id,
                    order_id=None,
                    available_delta=available_delta,
                    reserved_delta=0,
                    reason="manual_stock_adjustment",
                    at=now,
                )
            return variant_response(updated)
    except UniqueViolation as exc:
        raise HTTPException(status_code=409, detail={"code": "SKU_ALREADY_EXISTS"}) from exc


def resolve_order_variant(
    conn: psycopg.Connection[dict[str, Any]], line: OrderLineInput
) -> dict[str, Any]:
    if line.variantId:
        variant = fetch_active_variant(conn, line.variantId)
        if variant is None or not variant["active"] or not variant["product_active"]:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "VARIANT_UNAVAILABLE", "variantId": line.variantId},
            )
        if line.productId and line.productId != variant["product_id"]:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"code": "VARIANT_PRODUCT_MISMATCH", "variantId": line.variantId},
            )
        return variant

    variants = conn.execute(
        """
        SELECT v.*, p.name AS product_name, p.active AS product_active
        FROM product_variants v
        JOIN products p ON p.product_id = v.product_id
        WHERE v.product_id = %s AND v.active = TRUE AND p.active = TRUE
        LIMIT 2
        """,
        (line.productId,),
    ).fetchall()
    if not variants:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "PRODUCT_UNAVAILABLE", "productId": line.productId},
        )
    if len(variants) > 1:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "VARIANT_REQUIRED", "productId": line.productId},
        )
    return variants[0]


@app.post("/orders", dependencies=[Depends(require_api_key)])
def create_order(payload: OrderCreate, account: CheckoutCustomer) -> JSONResponse:
    payload.customer.phone = account["mobile"]
    request_hash = hashlib.sha256(f"{account['id']}:{fingerprint(payload)}".encode()).hexdigest()
    try:
        with connection() as conn:
            conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (payload.orderCode,))
            existing = conn.execute(
                "SELECT * FROM orders WHERE order_code = %s FOR UPDATE", (payload.orderCode,)
            ).fetchone()
            if existing is not None:
                if existing["request_fingerprint"] != request_hash:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail={"code": "ORDER_CODE_CONFLICT", "message": "This orderCode already belongs to a different order."},
                    )
                return JSONResponse(status_code=status.HTTP_200_OK, content=order_response(conn, existing, created=False))

            quantities: dict[str, int] = {}
            for line in payload.items:
                variant = resolve_order_variant(conn, line)
                variant_id = variant["variant_id"]
                quantities[variant_id] = quantities.get(variant_id, 0) + line.quantity

            variants = {
                row["variant_id"]: row
                for row in conn.execute(
                    """
                    SELECT v.*, p.name AS product_name, p.active AS product_active
                    FROM product_variants v
                    JOIN products p ON p.product_id = v.product_id
                    WHERE v.variant_id = ANY(%s)
                    ORDER BY v.variant_id COLLATE "C"
                    FOR UPDATE OF v
                    """,
                    (list(quantities),),
                )
            }

            snapshots: list[dict[str, Any]] = []
            total_amount = 0
            for variant_id in sorted(quantities):
                variant = variants.get(variant_id)
                if variant is None or not variant["active"] or not variant["product_active"]:
                    raise HTTPException(status_code=422, detail={"code": "VARIANT_UNAVAILABLE", "variantId": variant_id})
                quantity = quantities[variant_id]
                if variant["available_stock"] < quantity:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail={
                            "code": "INSUFFICIENT_STOCK",
                            "variantId": variant_id,
                            "available": variant["available_stock"],
                            "requested": quantity,
                        },
                    )
                line_total = variant["unit_price_toman"] * quantity
                total_amount += line_total
                snapshots.append(
                    {
                        "productId": variant["product_id"],
                        "variantId": variant_id,
                        "sku": variant["sku"],
                        "productName": variant["product_name"],
                        "color": variant["color"],
                        "attributes": variant["attributes"],
                        "unitPriceToman": variant["unit_price_toman"],
                        "quantity": quantity,
                        "lineTotalToman": line_total,
                    }
                )

            now = utc_now()
            order = conn.execute(
                """
                INSERT INTO orders (
                    order_code, customer, submitted_amount, total_amount_toman, status,
                    request_fingerprint, created_at, updated_at, customer_account_id
                ) VALUES (%s, %s, %s, %s, 'pending_confirmation', %s, %s, %s, %s)
                RETURNING *
                """,
                (
                    payload.orderCode,
                    Jsonb(payload.customer.model_dump()),
                    payload.submittedAmount,
                    total_amount,
                    request_hash,
                    now,
                    now,
                    account["id"],
                ),
            ).fetchone()
            for snapshot in snapshots:
                variant_id = snapshot["variantId"]
                quantity = snapshot["quantity"]
                conn.execute(
                    """
                    INSERT INTO order_items (
                        order_id, product_id, variant_id, sku_snapshot, product_name_snapshot,
                        color_snapshot, attributes_snapshot, unit_price_toman, quantity, line_total_toman
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        order["id"], snapshot["productId"], variant_id, snapshot["sku"],
                        snapshot["productName"], snapshot["color"], Jsonb(snapshot["attributes"]),
                        snapshot["unitPriceToman"], quantity, snapshot["lineTotalToman"],
                    ),
                )
                conn.execute(
                    """
                    UPDATE product_variants
                    SET available_stock = available_stock - %s,
                        reserved_stock = reserved_stock + %s,
                        updated_at = %s
                    WHERE variant_id = %s
                    """,
                    (quantity, quantity, now, variant_id),
                )
                insert_inventory_movement(
                    conn,
                    variant_id=variant_id,
                    order_id=order["id"],
                    available_delta=-quantity,
                    reserved_delta=quantity,
                    reason="order_reserved",
                    at=now,
                )
            conn.execute(
                """
                INSERT INTO order_status_history (order_id, old_status, new_status, changed_at, source)
                VALUES (%s, NULL, 'pending_confirmation', %s, 'api')
                """,
                (order["id"], now),
            )
            return JSONResponse(status_code=status.HTTP_201_CREATED, content=order_response(conn, order, created=True))
    except UniqueViolation:
        with connection() as conn:
            existing = conn.execute("SELECT * FROM orders WHERE order_code = %s", (payload.orderCode,)).fetchone()
            if existing is not None and existing["request_fingerprint"] == request_hash:
                return JSONResponse(status_code=status.HTTP_200_OK, content=order_response(conn, existing, created=False))
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={"code": "ORDER_CODE_CONFLICT", "message": "This orderCode already belongs to a different order."},
                )
        raise


@app.get("/orders/{order_code}", dependencies=[Depends(require_api_key)])
def get_order(order_code: str) -> dict[str, Any]:
    with connection() as conn:
        row = conn.execute("SELECT * FROM orders WHERE order_code = %s", (order_code,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail={"code": "ORDER_NOT_FOUND", "orderCode": order_code})
        return order_response(conn, row)


@app.get("/orders", dependencies=[Depends(require_api_key)])
def list_orders(
    order_status: Annotated[str | None, Query(alias="status", pattern="^(pending_confirmation|approved|rejected)$")] = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    with connection() as conn:
        return read_order_page(conn, order_status, limit, offset)


def read_order_page(
    conn: psycopg.Connection[dict[str, Any]], order_status: str | None, limit: int, offset: int,
    *, shipping: Literal["all", "shipped", "awaiting"] = "all",
) -> dict[str, Any]:
    conditions = {"all": "TRUE", "shipped": "shipped_at IS NOT NULL",
                  "awaiting": "status = 'approved' AND shipped_at IS NULL"}
    condition = conditions[shipping]
    params = ()
    if order_status is not None:
        condition += " AND status = %s"
        params = (order_status,)
    rows = conn.execute(
        f"SELECT * FROM orders WHERE {condition} ORDER BY created_at DESC, id DESC LIMIT %s OFFSET %s",
        (*params, limit, offset),
    ).fetchall()
    total = conn.execute(f"SELECT COUNT(*) AS count FROM orders WHERE {condition}", params).fetchone()["count"]
    items_by_order = order_items_by_order(conn, [row["id"] for row in rows])
    return {
        "items": [order_response(conn, row, items=items_by_order.get(row["id"], [])) for row in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@app.post("/orders/{order_code}/decision", dependencies=[Depends(require_api_key)])
def decide_order(order_code: str, request: OrderDecision) -> dict[str, Any]:
    with connection() as conn:
        return write_order_decision(conn, order_code, request)


def write_order_decision(
    conn: psycopg.Connection[dict[str, Any]], order_code: str, request: OrderDecision
) -> dict[str, Any]:
    decision = conn.execute(
        """
        SELECT public.decide_order(id, %s, 'admin_panel', %s, %s) AS result
        FROM orders
        WHERE order_code = %s
        """,
        (request.decision, request.adminId, request.adminName, order_code),
    ).fetchone()
    if decision is None:
        raise HTTPException(status_code=404, detail={"code": "ORDER_NOT_FOUND", "orderCode": order_code})
    result = decision["result"]
    if not result["ok"]:
        if result["code"] == "UNAUTHORIZED_ADMIN":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail={"code": result["code"]})
        if result["code"] == "ORDER_ALREADY_DECIDED":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": result["code"], "status": result.get("status")},
            )
        raise HTTPException(status_code=400, detail=result)
    updated = conn.execute("SELECT * FROM orders WHERE id = %s", (result["id"],)).fetchone()
    return order_response(conn, updated)


PANEL_SESSION_COOKIE = "pinora_admin"
PANEL_SESSION_SECONDS = 1800


def require_panel_credentials(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials | None, Security(ADMIN_LOGIN)],
) -> HTTPBasicCredentials:
    if credentials is None:
        token = request.cookies.get(PANEL_SESSION_COOKIE, "")
        if len(token) == 43:
            return HTTPBasicCredentials(username="", password="")
    if credentials is None:
        raise HTTPException(status_code=401, headers={"WWW-Authenticate": 'Basic realm="PINORA Admin"'})
    return credentials


def authenticate_panel_admin(
    conn: psycopg.Connection[dict[str, Any]], credentials: HTTPBasicCredentials, request: Request
) -> dict[str, str]:
    if not request.headers.get("authorization"):
        token = request.cookies.get(PANEL_SESSION_COOKIE, "")
        if len(token) == 43:
            row = conn.execute(
                """SELECT a.external_id, a.display_name FROM public.store_admin_sessions s
                   JOIN public.admin_identities a ON a.external_id = s.admin_external_id
                   WHERE s.token_hash = %s AND s.expires_at > now() AND a.channel = 'admin_panel' AND a.active""",
                (hashlib.sha256(token.encode()).hexdigest(),),
            ).fetchone()
            if row and row["display_name"]:
                return {"id": row["external_id"], "name": row["display_name"]}
        raise HTTPException(401, detail={"code": "ADMIN_SESSION_EXPIRED"})
    host = request.client.host if request.client else "unknown"
    ip_bucket = hashlib.sha256(f"panel:ip:{host}".encode()).hexdigest()
    login_bucket = hashlib.sha256(f"panel:ip-user:{host}:{credentials.username.lower()}".encode()).hexdigest()
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (ip_bucket,))
        admin = conn.execute(
            """
            WITH limits AS (
                SELECT COALESCE(bool_or(bucket = %s), false) AS login_failures,
                       ceil(max(extract(epoch FROM (window_start + interval '15 minutes' - now())))
                            FILTER (WHERE attempts >= CASE WHEN bucket = %s THEN 5 ELSE 30 END))::int
                            AS retry_after
                FROM public.customer_auth_limits
                WHERE bucket = ANY(%s) AND window_start > now() - interval '15 minutes'
            )
            SELECT a.external_id, a.display_name, a.active, a.panel_token_sha256, a.panel_password_scrypt,
                   limits.login_failures, limits.retry_after
            FROM limits
            LEFT JOIN public.admin_identities a ON a.channel = 'admin_panel' AND a.external_id = %s
            """,
            (login_bucket, login_bucket, [ip_bucket, login_bucket], credentials.username),
        ).fetchone()
        if admin["retry_after"]:
            raise HTTPException(429, detail={"code": "ADMIN_LOGIN_RATE_LIMITED"},
                                headers={"Retry-After": str(admin["retry_after"]), "Cache-Control": "no-store"})
        password = credentials.password
        matches = False
        if len(password) <= 128:
            if admin["panel_token_sha256"]:
                actual = hashlib.sha256(password.encode()).hexdigest()
                matches = secrets.compare_digest(actual, admin["panel_token_sha256"])
            else:
                stored = admin["panel_password_scrypt"]
                matches = verify_panel_password(password, stored or dummy_password_hash) and stored is not None
        if not matches:
            conn.execute("DELETE FROM public.customer_auth_limits WHERE window_start < now() - interval '1 day'")
            conn.execute(
                """
                INSERT INTO public.customer_auth_limits AS limits (bucket, attempts)
                SELECT bucket, 1 FROM unnest(%s::text[]) AS item(bucket) ORDER BY bucket
                ON CONFLICT (bucket) DO UPDATE
                SET attempts = CASE WHEN limits.window_start <= now() - interval '15 minutes' THEN 1
                                    ELSE least(limits.attempts + 1, 30) END,
                    window_start = CASE WHEN limits.window_start <= now() - interval '15 minutes' THEN now()
                                        ELSE limits.window_start END
                """,
                (sorted([ip_bucket, login_bucket]),),
            )
        elif admin["login_failures"] and admin["active"] and admin["display_name"]:
            conn.execute("DELETE FROM public.customer_auth_limits WHERE bucket = %s", (login_bucket,))
    if not matches:
        raise HTTPException(status_code=401, headers={"WWW-Authenticate": 'Basic realm="PINORA Admin"',
                                                      "Cache-Control": "no-store"})
    if not admin["active"] or not admin["display_name"]:
        raise HTTPException(status_code=403, detail={"code": "UNAUTHORIZED_ADMIN"})
    return {"id": admin["external_id"], "name": admin["display_name"]}


media_upload_slots = Semaphore(2)


def require_media_admin(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["media"], Header(alias="X-Admin-Action")],
) -> None:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)


@app.post("/admin/api/media", status_code=201, dependencies=[Depends(require_media_admin)])
async def upload_product_media(request: Request) -> JSONResponse:
    kind = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if kind not in FILE_TYPES:
        raise HTTPException(415, detail={"code": "INVALID_MEDIA"})
    settings = storage_settings()
    _, limit = FILE_TYPES[kind]
    if request.headers.get("content-length", "").isdigit() and int(request.headers["content-length"]) > limit:
        raise HTTPException(413, detail={"code": "MEDIA_TOO_LARGE"})
    async with media_upload_slots:
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > limit:
                raise HTTPException(413, detail={"code": "MEDIA_TOO_LARGE"})
            data.extend(chunk)
        url = await run_in_threadpool(upload_media, kind, bytes(data), settings)
    return JSONResponse({"url": url}, status_code=201, headers={"Cache-Control": "no-store"})


class ProductCategoryForm(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    label: str = Field(min_length=1, max_length=80)


@app.get("/product-categories")
def read_product_categories() -> list[dict]:
    with connection() as conn:
        return conn.execute(
            "SELECT id, label, english FROM public.product_categories ORDER BY created_at, id"
        ).fetchall()


@app.post("/admin/api/product-categories", status_code=201)
def add_product_category(
    request: Request, payload: ProductCategoryForm,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["product"], Header(alias="X-Admin-Action")],
) -> dict:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        row = conn.execute(
            """INSERT INTO public.product_categories (id, label, created_by)
               VALUES (%s, %s, %s) ON CONFLICT DO NOTHING RETURNING id, label, english""",
            ("cat-" + secrets.token_hex(10), payload.label, admin["name"]),
        ).fetchone()
        if not row:
            raise HTTPException(409, detail={"code": "CATEGORY_ALREADY_EXISTS"})
    return row


@app.delete("/admin/api/product-categories/{category_id}")
def delete_product_category(
    request: Request, category_id: str,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["product"], Header(alias="X-Admin-Action")],
) -> dict[str, bool]:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)
        category = conn.execute(
            "DELETE FROM public.product_categories WHERE id = %s RETURNING label",
            (category_id,),
        ).fetchone()
        if category:
            conn.execute(
                "UPDATE products SET category = NULL, updated_at = %s WHERE category IN (%s, %s)",
                (utc_now(), category_id, category["label"]),
            )
    return {"ok": True}


def store_category_id(conn, category_id: str) -> str | None:
    if not category_id:
        return None
    category = conn.execute(
        "SELECT id FROM public.product_categories WHERE id = %s FOR KEY SHARE",
        (category_id,),
    ).fetchone()
    if category is None:
        raise HTTPException(409, detail={"code": "CATEGORY_NOT_FOUND"})
    return category["id"]


class StoreProductForm(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=200)
    category: str = Field(max_length=120)
    description: str = Field(max_length=5000)
    price: int = Field(ge=0, le=9_000_000_000)
    discountPercent: int | None = Field(default=None, ge=0, le=99, strict=True)
    stock: int = Field(ge=0, le=2_000_000_000)
    images: list[Annotated[str, StringConstraints(pattern=r"^https?://", max_length=2000)]] = Field(max_length=20)
    videos: list[Annotated[str, StringConstraints(pattern=r"^https://", max_length=2000)]] = Field(default_factory=list, max_length=4)
    specifications: list[dict[Literal["label", "value"], Annotated[str, StringConstraints(max_length=1000)]]] = Field(max_length=40)
    usage: str = Field(max_length=5000)
    warnings: str = Field(max_length=5000)

    def display_fields(self) -> dict[str, Any]:
        return self.model_dump(include={"images", "videos", "specifications", "usage", "warnings"})

    def variant_pricing(self, current_attributes: dict) -> tuple[int, dict]:
        attributes = {**current_attributes, "storefront": self.display_fields()}
        percent = self.discountPercent
        if percent is None:
            return self.price, attributes
        attributes.pop("yaldaOffer", None)
        attributes.pop("discount", None)
        if not percent:
            return self.price, attributes
        sale_price = (self.price * (100 - percent) + 50) // 100
        attributes["discount"] = {"originalPrice": self.price, "percent": percent, "salePrice": sale_price}
        return sale_price, attributes


class ProductDescriptionInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=200)
    category: str = Field(max_length=80)
    description: str = Field(max_length=5000)
    usage: str = Field(max_length=5000)
    specifications: list[dict[Literal["label", "value"], Annotated[str, StringConstraints(max_length=1000)]]] = Field(max_length=40)


@app.post("/admin/api/products/description-preview")
def preview_product_description(
    request: Request, payload: ProductDescriptionInput,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["product"], Header(alias="X-Admin-Action")],
) -> dict[str, str]:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)
    status_code, result = request_admin_workflow(
        "product-copy", {"mode": "preview", "facts": payload.model_dump()}, timeout=45,
    )
    description = result.get("description")
    if status_code != 200 or not isinstance(description, str) or not 1 <= len(description.strip()) <= 1800:
        raise HTTPException(503, detail={"code": "PRODUCT_DESCRIPTION_UNAVAILABLE"})
    return {"description": description.strip()}


@app.post("/admin/api/products", status_code=201)
def create_store_product(
    request: Request, form: StoreProductForm,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["product"], Header(alias="X-Admin-Action")],
) -> dict[str, Any]:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        code = secrets.token_hex(12)
        price, attributes = form.variant_pricing({})
        return save_new_product(ProductCreate(
            productId=code, name=form.name, category=store_category_id(conn, form.category), description=form.description,
            createdByAdmin=admin["name"],
            variants=[VariantCreate(variantId=code, sku=code, unitPriceToman=price, stock=form.stock,
                                    attributes=attributes)],
        ), conn)


@app.put("/admin/api/products/{variant_id}")
def update_store_product(
    request: Request, variant_id: ProductId, form: StoreProductForm,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["product"], Header(alias="X-Admin-Action")],
) -> dict[str, Any]:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)
        category_id = store_category_id(conn, form.category)
        row = conn.execute("SELECT * FROM product_variants WHERE variant_id = %s AND active FOR UPDATE", (variant_id,)).fetchone()
        if row is None:
            raise HTTPException(404, detail={"code": "VARIANT_NOT_FOUND"})
        conn.execute(
            "UPDATE products SET name = %s, category = %s, description = %s, updated_at = %s WHERE product_id = %s",
            (form.name, category_id, form.description, utc_now(), row["product_id"]),
        )
        price, attributes = form.variant_pricing(row["attributes"])
        return save_variant(row["product_id"], variant_id, VariantUpdate(
            sku=row["sku"], color=row["color"], active=row["active"],
            attributes=attributes,
            unitPriceToman=price, stock=form.stock,
        ), conn)


@app.delete("/admin/api/products/{variant_id}")
def archive_store_variant(
    request: Request, variant_id: ProductId,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["product"], Header(alias="X-Admin-Action")],
) -> dict[str, bool]:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)
        conn.execute("UPDATE product_variants SET active = FALSE, updated_at = %s WHERE variant_id = %s", (utc_now(), variant_id))
    return {"ok": True}


class PanelDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    orderCode: OrderCode
    decision: Literal["approve", "reject"]


@app.get("/admin/orders", response_class=HTMLResponse)
def panel_orders(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    order_status: Annotated[Literal["pending_confirmation", "approved", "rejected"], Query(alias="status")] = "pending_confirmation",
    offset: Annotated[int, Query(ge=0)] = 0,
) -> HTMLResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        orders = read_order_page(conn, order_status, limit=20, offset=offset)
    return HTMLResponse(
        render_orders(orders, order_status, admin["name"]),
        headers={"Cache-Control": "no-store", "X-Frame-Options": "DENY"},
    )


@app.post("/admin/api/session")
def start_panel_session(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["session"], Header(alias="X-Admin-Action")],
) -> JSONResponse:
    if not request.headers.get("authorization"):
        raise HTTPException(401, detail={"code": "ADMIN_LOGIN_REQUIRED"})
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        page = read_order_page(conn, None, limit=30, offset=0)
        old_token = request.cookies.get(PANEL_SESSION_COOKIE, "")
        token = secrets.token_urlsafe(32)
        conn.execute(
            "DELETE FROM public.store_admin_sessions WHERE expires_at <= now() OR token_hash = %s",
            (hashlib.sha256(old_token.encode()).hexdigest(),),
        )
        conn.execute(
            "INSERT INTO public.store_admin_sessions VALUES (%s, %s, now() + (%s * interval '1 second'))",
            (hashlib.sha256(token.encode()).hexdigest(), admin["id"], PANEL_SESSION_SECONDS),
        )
    response = JSONResponse({**page, "adminName": admin["name"]}, headers={"Cache-Control": "no-store"})
    response.set_cookie(PANEL_SESSION_COOKIE, token, max_age=PANEL_SESSION_SECONDS,
                        secure=True, httponly=True, samesite="strict", path="/admin")
    return response


@app.delete("/admin/api/session")
def end_panel_session(
    request: Request, _: Annotated[Literal["session"], Header(alias="X-Admin-Action")],
) -> JSONResponse:
    token = request.cookies.get(PANEL_SESSION_COOKIE, "")
    if len(token) == 43:
        with panel_connection(request) as conn:
            conn.execute("DELETE FROM public.store_admin_sessions WHERE token_hash = %s",
                         (hashlib.sha256(token.encode()).hexdigest(),))
    response = JSONResponse({"ok": True}, headers={"Cache-Control": "no-store"})
    response.delete_cookie(PANEL_SESSION_COOKIE, path="/admin", secure=True, httponly=True, samesite="strict")
    return response


@app.get("/admin/api/orders")
def panel_orders_json(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    offset: Annotated[int, Query(ge=0)] = 0,
    shipping: Literal["all", "shipped", "awaiting"] = "all",
) -> JSONResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        page = read_order_page(conn, None, limit=30, offset=offset, shipping=shipping)
    return JSONResponse({**page, "shipping": shipping, "adminName": admin["name"]}, headers={"Cache-Control": "no-store"})


@app.post("/admin/api/orders/{order_code}/shipment")
def record_order_shipment(
    request: Request, order_code: OrderCode,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["shipment"], Header(alias="X-Admin-Action")],
) -> dict[str, bool]:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        row = conn.execute(
            """UPDATE orders SET shipped_at = now(), shipped_by_admin_name = %s, updated_at = now()
               WHERE order_code = %s AND status = 'approved' AND shipped_at IS NULL RETURNING id""",
            (admin["name"], order_code),
        ).fetchone()
        if row is None:
            raise HTTPException(409, detail={"code": "ORDER_CANNOT_BE_SHIPPED"})
    return {"ok": True}


@app.post("/admin/orders/decision")
def panel_decision(
    request: Request,
    payload: PanelDecision,
    background: BackgroundTasks,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["decision"], Header(alias="X-Admin-Action")],
) -> JSONResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        decision = OrderDecision(decision=payload.decision, adminId=admin["id"], adminName=admin["name"])
        result = write_order_decision(conn, payload.orderCode, decision)
    background.add_task(trigger_panel_sync, payload.orderCode)
    return JSONResponse(result, headers={"Cache-Control": "no-store"})


class PanelFaq(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    question: str = Field(min_length=1, max_length=300)
    answer: str = Field(min_length=1, max_length=4000)
    keywords: str = Field(default="", max_length=1000)
    category: Literal["catalog", "order_status", "info", "manager"]
    active: bool = True


class PanelFaqUpdate(PanelFaq):
    updatedAt: AwareDatetime


def admin_json(request: Request, data: Any) -> JSONResponse | None:
    if request.headers.get("Accept") == "application/json":
        return JSONResponse(jsonable_encoder(data), headers={"Cache-Control": "no-store", "Vary": "Accept"})
    return None


@app.get("/admin/faqs", response_class=HTMLResponse)
def panel_faqs(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    offset: Annotated[int, Query(ge=0)] = 0,
) -> HTMLResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        rows = conn.execute(
            """
            SELECT id, question, answer, keywords, category, active, updated_at, updated_by_admin
            FROM public.support_faqs ORDER BY id LIMIT 51 OFFSET %s
            """,
            (offset,),
        ).fetchall()
    return admin_json(request, {"rows": rows[:50], "more": len(rows) > 50}) or HTMLResponse(
        render_faqs(rows[:50], admin["name"], offset, len(rows) > 50),
        headers={"Cache-Control": "no-store", "X-Frame-Options": "SAMEORIGIN"},
    )


@app.post("/admin/faqs", status_code=201)
def create_panel_faq(
    request: Request,
    faq: PanelFaq,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["faq"], Header(alias="X-Admin-Action")],
) -> dict[str, int]:
    try:
        with panel_connection(request) as conn:
            admin = authenticate_panel_admin(conn, credentials, request)
            row = conn.execute(
                """
                INSERT INTO public.support_faqs
                    (question, answer, keywords, category, active, created_by_admin, updated_by_admin)
                VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id
                """,
                (faq.question, faq.answer, faq.keywords, faq.category, faq.active, admin["name"], admin["name"]),
            ).fetchone()
    except UniqueViolation as exc:
        raise HTTPException(status_code=409, detail={"code": "DUPLICATE_QUESTION"}) from exc
    return {"id": row["id"]}


@app.put("/admin/faqs/{faq_id}")
def update_panel_faq(
    request: Request,
    faq_id: int,
    faq: PanelFaqUpdate,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["faq"], Header(alias="X-Admin-Action")],
) -> dict[str, int]:
    try:
        with panel_connection(request) as conn:
            admin = authenticate_panel_admin(conn, credentials, request)
            row = conn.execute(
                """
                UPDATE public.support_faqs
                SET question = %s, answer = %s, keywords = %s, category = %s, active = %s, updated_by_admin = %s
                WHERE id = %s AND updated_at = %s
                RETURNING id
                """,
                (faq.question, faq.answer, faq.keywords, faq.category, faq.active, admin["name"], faq_id, faq.updatedAt),
            ).fetchone()
            if row is None:
                exists = conn.execute("SELECT 1 FROM public.support_faqs WHERE id = %s", (faq_id,)).fetchone()
                if not exists:
                    raise HTTPException(status_code=404, detail={"code": "FAQ_NOT_FOUND"})
                raise HTTPException(status_code=409, detail={"code": "FAQ_CHANGED"})
    except UniqueViolation as exc:
        raise HTTPException(status_code=409, detail={"code": "DUPLICATE_QUESTION"}) from exc
    return {"id": row["id"]}


class SiteContentUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=100)
    subtitle: str = Field(default="", max_length=300)
    announcement: str = Field(default="", max_length=600)
    version: int = Field(ge=1, le=2**63 - 2)


def admin_page(html: str) -> HTMLResponse:
    return HTMLResponse(html, headers={"Cache-Control": "no-store", "X-Frame-Options": "SAMEORIGIN"})


@app.get("/admin/workflows/client.js", include_in_schema=False)
def admin_workflow_script() -> FileResponse:
    return FileResponse(static_root / "admin_workflow.js", media_type="text/javascript",
                        headers={"X-Content-Type-Options": "nosniff"})


@app.post("/admin/workflows/{workflow}/start", status_code=202)
def run_panel_workflow(
    request: Request,
    workflow: PanelWorkflow,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["workflow"], Header(alias="X-Admin-Action")],
) -> JSONResponse:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)
        if workflow == "product-copy" and not conn.execute(
            """
            SELECT EXISTS (
              SELECT FROM public.product_copy_drafts d
              JOIN public.products p ON p.product_id = d.product_id
              WHERE p.active AND d.attempts < 3
                AND (d.status = 'queued' OR (d.status = 'generating' AND d.generation_until < now()))
            ) AS available
            """
        ).fetchone()["available"]:
            raise HTTPException(409, detail={"code": "NO_QUEUED_PRODUCT_COPY"})
    start_admin_workflow(workflow)
    return JSONResponse({"accepted": True}, status_code=202, headers={"Cache-Control": "no-store"})


@app.get("/admin/accounts", response_class=HTMLResponse)
def panel_accounts(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    offset: Annotated[int, Query(ge=0)] = 0,
) -> HTMLResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        rows = conn.execute(
            """
            SELECT * FROM (
                SELECT panel.external_id, panel.display_name, panel.active, panel.created_by_panel_admin,
                       panel.panel_token_sha256 IS NOT NULL AS token_login,
                       telegram.external_id AS telegram_chat_id, false AS awaiting_activation,
                       panel.created_at AS listed_at, panel.id::text AS tie_breaker
                FROM public.admin_identities panel
                LEFT JOIN public.admin_identities telegram ON telegram.linked_panel_id = panel.id
                WHERE panel.channel = 'admin_panel'
                UNION ALL
                SELECT NULL, application.applicant_name, false, approver.external_id, false,
                       application.telegram_chat_id, true, application.approved_at, application.id::text
                FROM public.admin_applications application
                JOIN public.admin_identities approver ON approver.id = application.approved_by
                WHERE application.state = 'approved' AND application.expires_at > now()
            ) AS accounts
            ORDER BY listed_at, tie_breaker LIMIT 51 OFFSET %s
            """,
            (offset,),
        ).fetchall()
    return admin_json(request, {"rows": rows[:50], "more": len(rows) > 50}) or admin_page(render_accounts(rows[:50], admin["name"], offset, len(rows) > 50))


@app.get("/admin/members", response_class=HTMLResponse)
def panel_members(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    offset: Annotated[int, Query(ge=0)] = 0,
) -> HTMLResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        rows = conn.execute(
            """
            SELECT * FROM (
                SELECT u.id::text AS id, COALESCE(c.email, u.email) AS email,
                       COALESCE(c.mobile, u.phone) AS phone, c.username, u.created_at, u.last_sign_in_at,
                       u.banned_until > now() AS blocked
                FROM auth.users u
                LEFT JOIN public.customers c ON c.auth_user_id = u.id
                WHERE NOT u.is_anonymous AND u.deleted_at IS NULL
                UNION ALL
                SELECT id::text, email, mobile, username, created_at, last_sign_in_at, false
                FROM public.customers WHERE auth_user_id IS NULL
            ) AS members
            ORDER BY created_at DESC, id DESC LIMIT 51 OFFSET %s
            """,
            (offset,),
        ).fetchall()
        waiting = conn.execute(
            """
            SELECT count(*) AS pending_signups
            FROM public.customer_email_queue q
            WHERE q.purpose = 'signup' AND q.state IN ('pending','sending','sent')
              AND NOT EXISTS (
                  SELECT 1 FROM auth.users u
                  WHERE lower(u.email) = q.email AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
              )
            """
        ).fetchone()["pending_signups"]
    return admin_json(request, {"rows": rows[:50], "more": len(rows) > 50, "pending": waiting}) or admin_page(render_members(rows[:50], admin["name"], offset, len(rows) > 50, waiting))


def read_site_content(conn: psycopg.Connection[dict[str, Any]]) -> dict[str, Any]:
    row = conn.execute(
        "SELECT title, subtitle, announcement, version, updated_at, updated_by_panel_admin FROM public.site_content WHERE id = 1"
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=503, detail={"code": "SITE_CONTENT_NOT_CONFIGURED"})
    return row


@app.get("/site/content")
def site_content() -> dict[str, str]:
    with connection() as conn:
        row = read_site_content(conn)
    return {field: row[field] for field in ("title", "subtitle", "announcement")}


ContentText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]


class StoreContact(BaseModel):
    model_config = ConfigDict(extra="forbid")
    phone: ContentText = ""
    email: ContentText = ""
    address: ContentText = ""
    instagram: ContentText = ""
    telegram: ContentText = ""
    notes: ContentText = ""


class StoreAbout(BaseModel):
    model_config = ConfigDict(extra="forbid")
    paragraphs: list[ContentText] = Field(max_length=30)


class StoreReview(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=2, max_length=100)
    comment: str = Field(min_length=5, max_length=1000)


class StoreReviewDecision(BaseModel):
    status: Literal["approved", "rejected"]


@app.get("/site/reviews")
def public_reviews() -> list[dict[str, Any]]:
    with connection() as conn:
        return conn.execute(
            "SELECT id, name, comment FROM public.store_reviews WHERE status = 'approved' ORDER BY id DESC LIMIT 50"
        ).fetchall()


@app.post("/site/reviews", status_code=201)
def submit_store_review(payload: StoreReview, customer: CheckoutCustomer) -> dict[str, bool]:
    with connection() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(%s::bigint)", (-customer["id"],))
        existing = conn.execute(
            "SELECT count(*) AS total FROM public.store_reviews WHERE customer_id = %s AND created_at >= now() - interval '24 hours'",
            (customer["id"],),
        ).fetchone()
        if existing["total"] >= 3:
            raise HTTPException(429, detail={"code": "REVIEW_LIMIT"})
        conn.execute(
            "INSERT INTO public.store_reviews (customer_id, name, comment) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
            (customer["id"], payload.name, payload.comment),
        )
    return {"ok": True}


class SupportTicketReply(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    reply: str = Field(min_length=1, max_length=3000)


@app.get("/admin/api/support/tickets")
def admin_support_tickets(request: Request, credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)]) -> JSONResponse:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)
        rows = conn.execute(
            """SELECT t.id, t.parent_id, root.customer_id AS sender_id, root.closed_at, t.question, t.created_at,
                      t.reply, t.answered_by, t.answered_at, t.answered_channel,
                      COALESCE(c.username, 'مهمان') AS username
               FROM public.support_tickets t
               JOIN public.support_tickets root ON root.id = COALESCE(t.parent_id, t.id)
               LEFT JOIN public.customers c ON c.id = root.customer_id
               ORDER BY (t.answered_at IS NOT NULL), t.id DESC LIMIT 100"""
        ).fetchall()
    return JSONResponse(jsonable_encoder(rows), headers={"Cache-Control": "no-store"})


@app.put("/admin/api/support/tickets/{ticket_id}")
def reply_to_support_ticket(
    request: Request, ticket_id: int, payload: SupportTicketReply,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["support"], Header(alias="X-Admin-Action")],
) -> dict[str, bool]:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        row = conn.execute(
            """UPDATE public.support_tickets
               SET reply = %s, answered_by = %s, answered_at = now(), answered_channel = 'admin_panel'
               WHERE id = %s AND answered_at IS NULL AND EXISTS (
                   SELECT 1 FROM public.support_tickets root
                   WHERE root.id = COALESCE(support_tickets.parent_id, support_tickets.id) AND root.closed_at IS NULL
               ) RETURNING id""",
            (payload.reply, admin["name"], ticket_id),
        ).fetchone()
        if not row:
            raise HTTPException(409, detail={"code": "SUPPORT_TICKET_ALREADY_ANSWERED"})
    return {"ok": True}


@app.post("/admin/api/support/tickets/{ticket_id}/close")
def close_admin_support_ticket(
    request: Request, ticket_id: int,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["support"], Header(alias="X-Admin-Action")],
) -> dict:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)
        row = conn.execute(
            """UPDATE public.support_tickets SET closed_at = COALESCE(closed_at, now())
               WHERE id = %s AND parent_id IS NULL RETURNING id""", (ticket_id,),
        ).fetchone()
        if not row:
            raise HTTPException(404, detail={"code": "TICKET_NOT_FOUND"})
    return {"ok": True}


@app.get("/admin/api/reviews")
def panel_reviews(
    request: Request, credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    status: Literal["pending", "approved", "rejected"] = "pending",
    offset: Annotated[int, Query(ge=0)] = 0,
) -> JSONResponse:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)
        rows = conn.execute(
            "SELECT id, name, comment FROM public.store_reviews WHERE status = %s ORDER BY id LIMIT 50 OFFSET %s",
            (status, offset),
        ).fetchall()
    return JSONResponse(rows, headers={"Cache-Control": "no-store"})


@app.put("/admin/api/reviews/{review_id}")
def moderate_review(
    request: Request, review_id: int, payload: StoreReviewDecision,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["review"], Header(alias="X-Admin-Action")],
) -> dict[str, bool]:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)
        row = conn.execute(
            "UPDATE public.store_reviews SET status = %s WHERE id = %s AND status = 'pending' RETURNING id",
            (payload.status, review_id),
        ).fetchone()
        if row is None:
            raise HTTPException(409, detail={"code": "REVIEW_ALREADY_PROCESSED"})
    return {"ok": True}


@app.delete("/admin/api/reviews/{review_id}")
def delete_review(
    request: Request, review_id: int,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["review"], Header(alias="X-Admin-Action")],
) -> dict[str, bool]:
    with panel_connection(request) as conn:
        authenticate_panel_admin(conn, credentials, request)
        conn.execute("DELETE FROM public.store_reviews WHERE id = %s", (review_id,))
    return {"ok": True}


class StoreCartLine(BaseModel):
    variantId: ProductId
    quantity: int = Field(strict=True, gt=0, le=10000)


class StoreCart(BaseModel):
    items: list[StoreCartLine] = Field(max_length=100)


def cart_identity(request: Request) -> tuple[str, str]:
    token = request.cookies.get("pinora_cart", "")
    if not (len(token) == 43 and all(ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_" for ch in token)):
        token = secrets.token_urlsafe(32)
    return token, hashlib.sha256(token.encode()).hexdigest()


def cart_response(token: str, items: list) -> JSONResponse:
    response = JSONResponse({"items": items}, headers={"Cache-Control": "no-store"})
    response.set_cookie("pinora_cart", token, max_age=30 * 86400, secure=True, httponly=True, samesite="strict", path="/shop/cart")
    return response


@app.get("/shop/cart")
def read_cart(request: Request) -> JSONResponse:
    token, key = cart_identity(request)
    with connection() as conn:
        row = conn.execute(
            "SELECT items FROM public.store_carts WHERE cart_hash = %s AND updated_at > now() - interval '30 days'", (key,)
        ).fetchone()
    return cart_response(token, row["items"] if row else [])


@app.put("/shop/cart")
def save_cart(request: Request, payload: StoreCart, _: Annotated[Literal["cart"], Header(alias="X-Store-Action")]) -> JSONResponse:
    token, key = cart_identity(request)
    items = [item.model_dump() for item in payload.items]
    if len({item.variantId for item in payload.items}) != len(items):
        raise HTTPException(422, detail={"code": "DUPLICATE_VARIANT"})
    with connection() as conn:
        conn.execute(
            """INSERT INTO public.store_carts (cart_hash, items) VALUES (%s, %s)
               ON CONFLICT (cart_hash) DO UPDATE SET items = EXCLUDED.items, updated_at = now()""",
            (key, Jsonb(items)),
        )
    return cart_response(token, items)


@app.get("/site/storefront")
def storefront_content() -> dict[str, Any]:
    with connection() as conn:
        row = conn.execute("SELECT contact, about_paragraphs FROM public.site_content WHERE id = 1").fetchone()
    return row or {"contact": {}, "about_paragraphs": None}


@app.put("/admin/api/storefront/{section}")
def save_storefront_content(
    request: Request,
    section: Literal["contact", "about"],
    payload: StoreContact | StoreAbout,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["site"], Header(alias="X-Admin-Action")],
) -> JSONResponse:
    if section == "contact" and isinstance(payload, StoreContact):
        column, value = "contact", payload.model_dump()
    elif section == "about" and isinstance(payload, StoreAbout):
        column, value = "about_paragraphs", [line for line in payload.paragraphs if line]
    else:
        raise HTTPException(422, detail={"code": "INVALID_STOREFRONT_CONTENT"})
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        row = conn.execute(
            f"""UPDATE public.site_content SET {column} = %s, updated_at = now(),
                updated_by_panel_admin = %s, version = version + 1 WHERE id = 1 RETURNING {column}""",
            (Jsonb(value), admin["id"]),
        ).fetchone()
        if row is None:
            raise HTTPException(503, detail={"code": "SITE_CONTENT_NOT_CONFIGURED"})
    return JSONResponse({"value": row[column]}, headers={"Cache-Control": "no-store"})


@app.get("/admin/site", response_class=HTMLResponse)
def panel_site_content(
    request: Request, credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)]
) -> HTMLResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        row = read_site_content(conn)
    return admin_json(request, row) or admin_page(render_site_content(row, admin["name"]))


@app.put("/admin/site")
def update_panel_site_content(
    request: Request,
    content: SiteContentUpdate,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["site"], Header(alias="X-Admin-Action")],
) -> JSONResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        row = conn.execute(
            """
            UPDATE public.site_content
            SET title = %s, subtitle = %s, announcement = %s, updated_by_panel_admin = %s,
                updated_at = now(), version = version + 1
            WHERE id = 1 AND version = %s
            RETURNING version
            """,
            (content.title, content.subtitle, content.announcement, admin["id"], content.version),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=409, detail={"code": "SITE_CONTENT_CHANGED"})
    return JSONResponse({"version": row["version"]}, headers={"Cache-Control": "no-store"})


@app.get("/admin/reports/orders", response_class=HTMLResponse)
def panel_order_report(
    request: Request, credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)]
) -> HTMLResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        row = conn.execute("SELECT * FROM public.daily_order_report()").fetchone()
    return admin_json(request, row) or admin_page(render_order_report(row, admin["name"]))


class ProductCopyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    productId: ProductId


class ProductCopyReview(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    decision: Literal["approve", "reject"]
    description: str = Field(default="", max_length=1800)
    caption: str = Field(default="", max_length=400)
    hashtags: list[str] = Field(default_factory=list, max_length=5)

    @model_validator(mode="after")
    def validate_copy(self) -> ProductCopyReview:
        if self.decision == "reject":
            return self
        if not 1 <= len(self.description.split()) <= 80 or not self.caption:
            raise ValueError("Approved copy needs a description of 1 to 80 words and a caption.")
        tags = [tag.strip().removeprefix("#") for tag in self.hashtags]
        if len(set(tag.casefold() for tag in tags)) != 5 or any(
            not 1 <= len(tag) <= 40 or any(not (char.isalnum() or char == "_") for char in tag)
            for tag in tags
        ):
            raise ValueError("Approved copy needs five distinct hashtags.")
        self.hashtags = ["#" + tag for tag in tags]
        return self


@app.get("/admin/product-copy", response_class=HTMLResponse)
def panel_product_copy(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    offset: Annotated[int, Query(ge=0)] = 0,
) -> HTMLResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        rows = conn.execute(
            """
            SELECT d.id, d.product_id, p.name AS product_name, d.status,
                   d.description, d.caption, d.hashtags, d.requested_by, d.decided_by
            FROM public.product_copy_drafts d
            JOIN public.products p ON p.product_id = d.product_id
            ORDER BY d.id DESC LIMIT 51 OFFSET %s
            """,
            (offset,),
        ).fetchall()
        products = conn.execute(
            "SELECT product_id, name FROM public.products WHERE active ORDER BY name, id LIMIT 100"
        ).fetchall()
    return admin_json(request, {"rows": rows[:50], "more": len(rows) > 50, "products": products}) or admin_page(render_product_copy(rows[:50], admin["name"], offset, len(rows) > 50, products))


@app.post("/admin/product-copy", status_code=201)
def queue_product_copy(
    request: Request,
    payload: ProductCopyRequest,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["product-copy"], Header(alias="X-Admin-Action")],
) -> dict[str, int]:
    try:
        with panel_connection(request) as conn:
            admin = authenticate_panel_admin(conn, credentials, request)
            row = conn.execute(
                """
                INSERT INTO public.product_copy_drafts (product_id, requested_by)
                SELECT product_id, %s FROM public.products WHERE product_id = %s AND active
                RETURNING id
                """,
                (admin["id"], payload.productId),
            ).fetchone()
            if row is None:
                raise HTTPException(status_code=404, detail={"code": "PRODUCT_NOT_FOUND"})
    except UniqueViolation as exc:
        raise HTTPException(status_code=409, detail={"code": "PRODUCT_COPY_ALREADY_OPEN"}) from exc
    return {"id": row["id"]}


@app.put("/admin/product-copy/{draft_id}")
def review_product_copy(
    request: Request,
    draft_id: int,
    payload: ProductCopyReview,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    _: Annotated[Literal["product-copy"], Header(alias="X-Admin-Action")],
) -> dict[str, str]:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        row = conn.execute(
            "SELECT product_id, status, product_updated_at FROM public.product_copy_drafts WHERE id = %s FOR UPDATE",
            (draft_id,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail={"code": "PRODUCT_COPY_NOT_FOUND"})
        if row["status"] != "review":
            raise HTTPException(status_code=409, detail={"code": "PRODUCT_COPY_NOT_IN_REVIEW"})
        if payload.decision == "approve":
            saved = conn.execute(
                """
                UPDATE public.products
                SET description = %s, marketing_caption = %s, marketing_hashtags = %s, updated_at = now()
                WHERE product_id = %s AND active AND updated_at = %s
                """,
                (payload.description, payload.caption, payload.hashtags, row["product_id"], row["product_updated_at"]),
            )
            if saved.rowcount != 1:
                raise HTTPException(status_code=409, detail={"code": "PRODUCT_CHANGED"})
            state = "approved"
            conn.execute(
                "UPDATE public.product_copy_drafts SET description = %s, caption = %s, hashtags = %s WHERE id = %s",
                (payload.description, payload.caption, payload.hashtags, draft_id),
            )
        else:
            state = "rejected"
        conn.execute(
            "UPDATE public.product_copy_drafts SET status = %s, decided_by = %s, updated_at = now() WHERE id = %s",
            (state, admin["id"], draft_id),
        )
    return {"status": state}


@app.get("/admin/incidents", response_class=HTMLResponse)
def panel_incidents(
    request: Request,
    credentials: Annotated[HTTPBasicCredentials, Depends(require_panel_credentials)],
    offset: Annotated[int, Query(ge=0)] = 0,
) -> HTMLResponse:
    with panel_connection(request) as conn:
        admin = authenticate_panel_admin(conn, credentials, request)
        rows = conn.execute(
            """
            SELECT id, workflow_name, source_execution_id, node_name, error_kind, created_at
            FROM public.workflow_incidents ORDER BY id DESC LIMIT 51 OFFSET %s
            """,
            (offset,),
        ).fetchall()
    return admin_json(request, {"rows": rows[:50], "more": len(rows) > 50}) or admin_page(render_incidents(rows[:50], admin["name"], offset, len(rows) > 50))


store_dist = Path(__file__).resolve().parents[1] / "store-dist"
if (store_dist / "index.html").is_file() and (store_dist / "assets").is_dir():
    app.mount("/store/assets", StaticFiles(directory=store_dist / "assets"), name="store-assets")

    @app.get("/admin", include_in_schema=False)
    def storefront_admin() -> RedirectResponse:
        return RedirectResponse("/store/admin", status_code=302)

    @app.get("/store", include_in_schema=False)
    @app.get("/store/{page:path}", include_in_schema=False)
    def storefront(page: str = "") -> FileResponse:
        if page == "robots.txt":
            return FileResponse(store_dist / "robots.txt", media_type="text/plain")
        return FileResponse(store_dist / "index.html", headers={"Cache-Control": "no-cache"})
