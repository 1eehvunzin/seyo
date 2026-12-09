"""Basic guards against running up the AI bill on purpose (scripts hammering the AI endpoints).

Three layers, cheapest first:
1. burst limits in memory, per IP and per person (account, or device id): stops tight loops;
2. the per-person allowances already in routes (monthly AI uses, guest tries, order turns per day);
3. a daily budget for the whole service: past it, AI answers pause until tomorrow (KST) instead of
   the bill growing without end, however many IPs or accounts an attack uses.
"""

import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status
from sqlalchemy.orm import Session

from .config import get_settings
from .models import GuestUsage

_hits: dict[str, deque[float]] = defaultdict(deque)
_lock = threading.Lock()

# (max calls, seconds)
PER_IP = [(10, 60), (120, 3600)]
PER_PERSON = [(6, 60), (60, 3600)]


def client_ip(request: Request) -> str:
    """The address our proxy saw: the last X-Forwarded-For entry (earlier ones are whatever the
    client claimed), else the socket peer."""
    fwd = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
    return fwd[-1] if fwd else (request.client.host if request.client else "unknown")


def _over(key: str, rules: list[tuple[int, int]]) -> bool:
    now = time.monotonic()
    longest = max(w for _, w in rules)
    with _lock:
        q = _hits[key]
        while q and now - q[0] > longest:
            q.popleft()
        if any(sum(1 for t in q if now - t <= w) >= n for n, w in rules):
            return True
        q.append(now)
        if len(_hits) > 50_000:  # never grow without end
            for k in [k for k, v in _hits.items() if not v or now - v[-1] > longest][:10_000]:
                _hits.pop(k, None)
    return False


def burst(request: Request, person: str | None) -> None:
    """Too many AI calls in a short time → 429."""
    if _over(f"ip:{client_ip(request)}", PER_IP) or (person and _over(f"p:{person}", PER_PERSON)):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "조금 천천히 해 주세요. 잠시 후 다시 할 수 있어요")


def budget(db: Session, day: str) -> None:
    """Counts one AI call against the service's daily budget (0 = no budget)."""
    cap = get_settings().ai_daily_budget
    if cap <= 0:
        return
    row = db.get(GuestUsage, ("budget", "all", day))
    if row is None:
        row = GuestUsage(kind="budget", key="all", day=day, edits=0)
        db.add(row)
    if row.edits >= cap:
        db.rollback()
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "오늘은 AI를 많이 써서 잠시 쉬어요. 내일 다시 해 주세요")
    row.edits += 1
    db.commit()


def reset() -> None:
    """tests"""
    with _lock:
        _hits.clear()
