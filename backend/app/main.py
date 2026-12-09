import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .db import init_db
from .routes import router


@asynccontextmanager
async def lifespan(_: FastAPI):
    s = get_settings()
    if s.env == "prod" and (s.dev_login or s.dev_billing or s.jwt_secret.startswith("dev")):
        raise RuntimeError("prod needs DEV_LOGIN=false, DEV_BILLING=false and a real JWT_SECRET")
    init_db()
    yield


app = FastAPI(title="seyo API", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in get_settings().cors_origins.split(",")],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router)

log = logging.getLogger("seyo")


@app.exception_handler(RequestValidationError)
async def _invalid(request: Request, exc: RequestValidationError):
    # which field and why (no values: they can be page content)
    log.warning("422 %s %s: %s", request.method, request.url.path, [(e.get("loc"), e.get("type")) for e in exc.errors()])
    return await request_validation_exception_handler(request, exc)


@app.get("/health", include_in_schema=False)
def health():
    return {"ok": True}
