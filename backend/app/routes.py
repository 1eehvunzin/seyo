import json
import logging
import secrets
import random
import re
from datetime import datetime, timedelta, timezone
from html import escape
from typing import Any, Literal

import httpx

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status
from fastapi.responses import HTMLResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from . import ai, code, order, pinterest
from .auth import LoginError, current_user, kakao_code_to_token, optional_user, issue_token, upsert_user, verify_apple, verify_kakao
from .billing import BillingError, verify_apple_jws, verify_signed_transaction
from .config import get_settings
from .db import SessionLocal, get_db
from .models import AiUsage, Device, Comment, Feedback, Follow, GuestUsage, Rating, Membership, Page, Purchase, User, new_token, now
from .serialize import FACE_COLORS, page_out, person
from . import guard, reminders

log = logging.getLogger("seyo.routes")

router = APIRouter()

# Fields the app sends that live in columns, not in the stored doc.
SHARING_KEYS = {"id", "owner", "members", "inviteToken", "version", "createdAt", "updatedAt"}
# 멤버는 페이지 "쓰기"만 (체크, 입력, 기록). 모양 바꾸기는 방장만.
MEMBER_WRITABLE = {"main", "memo"}


def _kst_day() -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=9)).date().isoformat()


def _me_out(u: User) -> dict:
    # named: false when the login gave no name (the app asks for a nickname once)
    # agreed: 만 14세 이상 + 약관 동의 done once for this account (asked right after the first login)
    return {**person(u), "named": bool(u.name), "plus": u.is_plus(), "plusUntil": u.plus_until.isoformat() if u.plus_until else None, "paywallSeen": u.paywall_seen, "agreed": u.agreed_at is not None}


# ───────── auth ─────────


class AppleLogin(BaseModel):
    identity_token: str
    name: str | None = Field(None, description="Apple sends the name only on the first sign-in; the app forwards it")
    nonce: str | None = Field(None, max_length=128, description="web: the nonce put in the authorize request")


class KakaoLogin(BaseModel):
    access_token: str


class DevLogin(BaseModel):
    name: str = "나"
    sub: str = "dev-user"


def _session(db: Session, user: User) -> dict:
    return {"accessToken": issue_token(user), "user": _me_out(user)}


@router.post("/auth/apple", tags=["auth"])
def login_apple(body: AppleLogin, db: Session = Depends(get_db)):
    try:
        sub, _email = verify_apple(body.identity_token, body.nonce)
    except LoginError as e:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Apple 로그인을 확인하지 못했어요") from e
    return _session(db, upsert_user(db, "apple", sub, body.name))


@router.post("/auth/kakao", tags=["auth"])
def login_kakao(body: KakaoLogin, db: Session = Depends(get_db)):
    try:
        sub, nickname = verify_kakao(body.access_token)
    except LoginError as e:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "카카오 로그인을 확인하지 못했어요") from e
    return _session(db, upsert_user(db, "kakao", sub, nickname))


class KakaoCode(BaseModel):
    code: str = Field(min_length=4, max_length=512)
    redirect_uri: str = Field(max_length=300)


@router.post("/auth/kakao/code", tags=["auth"])
def login_kakao_code(body: KakaoCode, db: Session = Depends(get_db)):
    """Web: Kakao redirected back with ?code=; exchange it, then the same as /auth/kakao."""
    base = get_settings().public_base_url.rstrip("/")
    if not body.redirect_uri.startswith(base + "/"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "잘못된 로그인 주소예요")
    try:
        sub, nickname = verify_kakao(kakao_code_to_token(body.code, body.redirect_uri))
    except LoginError as e:
        log.warning("kakao web login: %s", e)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "카카오 로그인을 확인하지 못했어요") from e
    return _session(db, upsert_user(db, "kakao", sub, nickname))


@router.post("/auth/dev", tags=["auth"], include_in_schema=get_settings().dev_login)
def login_dev(body: DevLogin, db: Session = Depends(get_db)):
    if not get_settings().dev_login:
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    return _session(db, upsert_user(db, "dev", body.sub, body.name))


# ───────── me ─────────


@router.get("/me", tags=["me"])
def me(user: User = Depends(current_user)):
    return _me_out(user)


class MePatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=20)
    # true = 만 14세 이상이고 약관·개인정보 처리방침에 동의 (once per account)
    agreed: bool | None = None
    # 프로필: face = one emoji or letter ("" = back to the name's first letter), bg from the palette
    face: str | None = Field(None, max_length=8)
    bg: str | None = None
    bio: str | None = Field(None, max_length=60)
    # @아이디: 3–20 of a-z 0-9 . _ (unique); "" clears it
    handle: str | None = Field(None, max_length=20)
    # profile photo: a small image data URL ("" = back to the letter)
    photo: str | None = Field(None, max_length=300_000)


@router.patch("/me", tags=["me"])
def update_me(body: MePatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Nickname (shown to people on shared pages; Apple on the web and Kakao without the
    nickname consent give none, so the app asks once after login), and the one-time consent."""
    if body.name is not None:
        name = " ".join(body.name.split())
        if not name:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "이름을 적어 주세요")
        user.name = name
    if body.agreed and user.agreed_at is None:
        user.agreed_at = now()
    if body.face is not None:
        face = body.face.strip()
        if len(face) > 2 and not any(ord(c) > 0x2000 for c in face):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "프로필 글자는 한 글자나 이모지 하나만 돼요")
        user.face = face or None
    if body.bg is not None:
        if body.bg not in FACE_COLORS:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "고를 수 있는 색이 아니에요")
        user.face_bg = body.bg
    if body.bio is not None:
        user.bio = " ".join(body.bio.split()) or None
    if body.handle is not None:
        h = body.handle.strip().lstrip("@").lower()
        if h and not HANDLE.fullmatch(h):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "아이디는 영어 소문자·숫자·마침표·밑줄로 3~20자예요")
        if h and db.query(User).filter(User.handle == h, User.id != user.id).first():
            raise HTTPException(status.HTTP_409_CONFLICT, "이미 쓰고 있는 아이디예요")
        user.handle = h or None
    if body.photo is not None:
        if body.photo and not body.photo.startswith("data:image/"):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "사진을 다시 골라 주세요")
        user.photo = body.photo or None
    db.commit()
    return _me_out(user)


HANDLE = re.compile(r"[a-z0-9](?:[a-z0-9._]{1,18})[a-z0-9]")


@router.get("/handles/{handle}", tags=["me"])
def handle_free(handle: str, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """Is this @아이디 free? (checked while typing)"""
    h = handle.strip().lstrip("@").lower()
    if not HANDLE.fullmatch(h):
        return {"ok": False, "reason": "아이디는 영어 소문자·숫자·마침표·밑줄로 3~20자예요"}
    taken = db.query(User).filter(User.handle == h, *([User.id != user.id] if user else [])).first()
    return {"ok": not taken, "reason": "이미 쓰고 있는 아이디예요" if taken else ""}


@router.post("/me/paywall-seen", tags=["me"])
def paywall_seen(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """홈 첫 진입 구독 모달은 한 번만."""
    user.paywall_seen = True
    db.commit()
    return _me_out(user)


@router.delete("/me", status_code=204, tags=["me"])
def delete_account(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """App Store requires in-app account deletion. Owned pages go too; memberships are removed."""
    db.query(Page).filter_by(owner_id=user.id).delete()
    db.query(Membership).filter_by(user_id=user.id).delete()
    db.delete(user)
    db.commit()
    return Response(status_code=204)


# ───────── pages ─────────


def _get_page(db: Session, page_id: str) -> Page:
    p = db.get(Page, page_id)
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "페이지를 찾을 수 없어요")
    return p


def _role(p: Page, user: User) -> Literal["owner", "member"] | None:
    if p.owner_id == user.id:
        return "owner"
    if any(m.user_id == user.id for m in p.memberships):
        return "member"
    return None


def _require(p: Page, user: User, owner_only: bool = False) -> str:
    role = _role(p, user)
    if role is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "페이지를 찾을 수 없어요")
    if owner_only and role != "owner":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "방장만 할 수 있어요")
    return role


def _clean(doc: dict) -> dict:
    return {k: v for k, v in doc.items() if k not in SHARING_KEYS}


class PageCreate(BaseModel):
    page: dict[str, Any]


class PagePatch(BaseModel):
    patch: dict[str, Any]
    base_version: int | None = Field(None, description="version the client edited; stale → 409 so the app can refetch")


@router.get("/pages", tags=["pages"])
def list_pages(user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned = db.query(Page).filter_by(owner_id=user.id).all()
    shared = db.query(Page).join(Membership).filter(Membership.user_id == user.id).all()
    pages = sorted([*owned, *shared], key=lambda p: p.created_at, reverse=True)
    return [page_out(p, user) for p in pages]


@router.post("/pages", status_code=201, tags=["pages"])
def create_page(body: PageCreate, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_settings()
    if not user.is_plus() and db.query(Page).filter_by(owner_id=user.id).count() >= s.free_pages:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "무료로는 여기까지 만들 수 있어요")
    if not isinstance(body.page.get("main"), dict) or "kind" not in body.page["main"]:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "페이지 내용이 비어 있어요")
    doc = _clean(body.page)
    doc.pop("approved", None)  # 마켓 심사: only an admin sets it
    doc.pop("copies", None)
    p = Page(owner_id=user.id, doc=doc)
    db.add(p)
    db.commit()
    if doc.get("published"):
        _review_notice(p, user, db)
    return page_out(p, user)


@router.get("/pages/{page_id}", tags=["pages"])
def get_page(page_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _get_page(db, page_id)
    _require(p, user)
    return page_out(p, user)


@router.patch("/pages/{page_id}", tags=["pages"])
def update_page(page_id: str, body: PagePatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _get_page(db, page_id)
    role = _require(p, user)
    if body.base_version is not None and body.base_version != p.version:
        raise HTTPException(status.HTTP_409_CONFLICT, "다른 사람이 먼저 고쳤어요. 새로 불러올게요")
    patch = _clean(body.patch)
    patch.pop("copies", None)  # 마켓 count: only /copies/{id}/taken moves it
    patch.pop("approved", None)  # 마켓 심사: only an admin sets it
    asked_review = bool(patch.get("published")) and not p.doc.get("published")
    if role == "member":
        extra = set(patch) - MEMBER_WRITABLE
        if extra:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "페이지 모양은 방장만 바꿀 수 있어요")
        if "main" in patch and patch["main"].get("kind") != p.doc.get("main", {}).get("kind"):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "페이지 모양은 방장만 바꿀 수 있어요")
        if "memo" in patch and p.doc.get("memo") is None:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "메모 칸은 방장만 만들 수 있어요")
    p.doc = {**p.doc, **patch}
    if "main" in patch and p.doc.get("approved"):
        p.doc = {**p.doc, "approved": False}  # changed tool → 심사 again
        asked_review = bool(p.doc.get("published"))
    p.version += 1
    p.updated_at = now()
    db.commit()
    if asked_review:
        _review_notice(p, user, db)
    return page_out(p, user)


@router.delete("/pages/{page_id}", status_code=204, tags=["pages"])
def delete_page(page_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _get_page(db, page_id)
    _require(p, user, owner_only=True)
    db.delete(p)
    db.commit()
    return Response(status_code=204)


# ───────── sharing ─────────


@router.post("/pages/{page_id}/invite/reset", tags=["sharing"])
def reset_invite(page_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """링크 새로 만들기: the old link stops working (내보낸 사람이 다시 못 들어오게)."""
    p = _get_page(db, page_id)
    _require(p, user, owner_only=True)
    p.invite_token = new_token()
    db.commit()
    return {"inviteToken": p.invite_token, "inviteUrl": invite_url(p.invite_token)}


@router.delete("/pages/{page_id}/members/{member_id}", status_code=204, tags=["sharing"])
def kick(page_id: str, member_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _get_page(db, page_id)
    _require(p, user, owner_only=True)
    db.query(Membership).filter_by(page_id=p.id, user_id=member_id).delete()
    db.commit()
    return Response(status_code=204)


@router.post("/pages/{page_id}/leave", status_code=204, tags=["sharing"])
def leave(page_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _get_page(db, page_id)
    if _require(p, user) == "owner":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "방장은 나갈 수 없어요. 페이지를 지워 주세요")
    db.query(Membership).filter_by(page_id=p.id, user_id=user.id).delete()
    db.commit()
    return Response(status_code=204)


def invite_url(token: str) -> str:
    return f"{get_settings().public_base_url.rstrip('/')}/join/{token}"


@router.get("/invites/{token}", tags=["sharing"])
def invite_preview(token: str, db: Session = Depends(get_db)):
    p = db.query(Page).filter_by(invite_token=token).one_or_none()
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "이 링크로는 들어갈 수 없어요")
    return {"pageName": p.doc.get("name", ""), "owner": person(p.owner), "memberCount": len(p.memberships) + 1}


@router.post("/invites/{token}/join", tags=["sharing"])
def join(token: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = db.query(Page).filter_by(invite_token=token).one_or_none()
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "이 링크로는 들어갈 수 없어요")
    if _role(p, user) is None:
        db.add(Membership(page_id=p.id, user_id=user.id))
        db.commit()
        db.refresh(p)
        # the owner hears about it (and nobody else's details go anywhere)
        reminders.push_to(db, p.owner_id, p.doc.get("name", "seyo"), f"{user.name or '친구'}님이 초대 링크로 들어와 함께 써요", {"url": f"/page/{p.id}"})
    return page_out(p, user)


# ───────── comments (피그마식 버블) ─────────


def _comment_out(c: Comment) -> dict:
    return {"id": c.id, "parentId": c.parent_id, "x": c.x, "y": c.y, "text": c.text, "resolved": c.resolved, "author": person(c.user), "createdAt": c.created_at.isoformat() if c.created_at else None}


@router.get("/pages/{page_id}/comments", tags=["comments"])
def list_comments(page_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Pins and their threads, oldest first. People on the page only."""
    _require(_get_page(db, page_id), user)
    return [_comment_out(c) for c in db.query(Comment).filter(Comment.page_id == page_id).order_by(Comment.created_at)]


class CommentIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    x: float = Field(0, ge=0, le=1)
    y: float = Field(0, ge=0, le=1)
    parent_id: str | None = Field(None, alias="parentId")

    model_config = {"populate_by_name": True}


@router.post("/pages/{page_id}/comments", status_code=201, tags=["comments"])
def add_comment(page_id: str, body: CommentIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _get_page(db, page_id)
    _require(p, user)
    guard.burst(request, user.id)
    root = None
    if body.parent_id:
        root = db.get(Comment, body.parent_id)
        if not root or root.page_id != page_id or root.parent_id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "댓글을 찾을 수 없어요")
    c = Comment(page_id=page_id, user_id=user.id, parent_id=root.id if root else None, x=root.x if root else body.x, y=root.y if root else body.y, text=body.text.strip())
    if root:
        root.resolved = False
    db.add(c)
    db.commit()
    db.refresh(c)
    # everyone else on the page hears about it
    others = {p.owner_id, *[m.user_id for m in p.memberships]} - {user.id}
    for uid in others:
        reminders.push_to(db, uid, p.doc.get("name", "seyo"), f"{user.name or '친구'}님의 댓글: {c.text[:60]}", {"url": f"/page/{p.id}?comment={root.id if root else c.id}"})
    return _comment_out(c)


class CommentPatch(BaseModel):
    resolved: bool | None = None
    text: str | None = Field(None, min_length=1, max_length=1000)


@router.patch("/comments/{comment_id}", tags=["comments"])
def edit_comment(comment_id: str, body: CommentPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """해결 (anyone on the page) or edit the text (the author)."""
    c = db.get(Comment, comment_id)
    if not c:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "댓글을 찾을 수 없어요")
    _require(_get_page(db, c.page_id), user)
    if body.resolved is not None:
        c.resolved = body.resolved
    if body.text is not None:
        if c.user_id != user.id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "내 댓글만 고칠 수 있어요")
        c.text = body.text.strip()
    db.commit()
    return _comment_out(c)


@router.delete("/comments/{comment_id}", status_code=204, tags=["comments"])
def delete_comment(comment_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """The author (or the page owner) deletes it; a pin takes its thread with it."""
    c = db.get(Comment, comment_id)
    if not c:
        return
    p = _get_page(db, c.page_id)
    _require(p, user)
    if c.user_id != user.id and p.owner_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "내 댓글만 지울 수 있어요")
    if not c.parent_id:
        db.query(Comment).filter(Comment.parent_id == c.id).delete()
    db.delete(c)
    db.commit()


@router.get("/copies/{page_id}", tags=["sharing"])
def copy_preview(page_id: str, db: Session = Depends(get_db)):
    """담기 링크: a code app the owner opened for copying (doc.published). Only the app itself goes
    out (name + HTML), never what the owner wrote in it, so anyone with the link gets a blank copy."""
    p = db.get(Page, page_id)
    main = (p.doc.get("main") or {}) if p else {}
    if not p or not p.doc.get("published") or main.get("kind") != "app":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "이 링크로는 담을 수 없어요")
    return {"name": p.doc.get("name", ""), "html": main.get("html", ""), "device": p.doc.get("device"), "owner": person(p.owner), "desc": p.doc.get("desc") or "", "copies": int(p.doc.get("copies") or 0)}


@router.post("/copies/{page_id}/taken", status_code=204, tags=["sharing"])
def copy_taken(page_id: str, db: Session = Depends(get_db)):
    """Someone put this tool in their pages: counted for the 마켓 (담은 사람 n명)."""
    p = db.get(Page, page_id)
    if not p or not p.doc.get("published"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "이 링크로는 담을 수 없어요")
    p.doc = {**p.doc, "copies": int(p.doc.get("copies") or 0) + 1}
    db.commit()
    return Response(status_code=204)


@router.get("/market", tags=["sharing"])
def market(q: str = "", db: Session = Depends(get_db)):
    """seyo 마켓: tools people put up (published code apps), most taken first. No login needed.
    Like /copies, only the tool goes out (name + HTML), never what its owner wrote in it."""
    items = [t for t in _market_tools(db) if not q or q.strip().lower() in t["name"].lower()]
    items.sort(key=lambda i: i["copies"], reverse=True)
    return items[:60]


def _market_tools(db: Session, owner_id: str | None = None) -> list[dict]:
    rows = db.query(Page).filter(*([Page.owner_id == owner_id] if owner_id else [])).order_by(Page.updated_at.desc()).limit(500).all()
    out = []
    for p in rows:
        main = p.doc.get("main") or {}
        if not p.doc.get("published") or not p.doc.get("approved") or main.get("kind") != "app":  # 심사 통과만
            continue
        out.append({"id": p.id, "name": p.doc.get("name", ""), "html": main.get("html", ""), "device": p.doc.get("device"), "owner": person(p.owner), "copies": int(p.doc.get("copies") or 0), "desc": p.doc.get("desc") or ""})
    return out


def _rater(user: User | None, device_id: str | None) -> str:
    return f"u:{user.id}" if user else f"d:{_guest_device(device_id)}"


def _ratings(db: Session, page_id: str, rater: str | None) -> dict:
    rows = db.query(Rating).filter(Rating.page_id == page_id).all()
    counts = [sum(1 for r in rows if r.stars == n) for n in range(1, 6)]
    mine = next((r.stars for r in rows if r.rater == rater), 0) if rater else 0
    return {"avg": round(sum(r.stars for r in rows) / len(rows), 1) if rows else 0, "count": len(rows), "counts": counts, "mine": mine}


@router.get("/market/{page_id}/ratings", tags=["sharing"])
def ratings(page_id: str, user: User | None = Depends(optional_user), x_device_id: str | None = Header(None), db: Session = Depends(get_db)):
    rater = f"u:{user.id}" if user else (f"d:{x_device_id}" if x_device_id else None)
    return _ratings(db, page_id, rater)


class RateIn(BaseModel):
    stars: int = Field(ge=1, le=5)


@router.put("/market/{page_id}/rating", tags=["sharing"])
def rate(page_id: str, body: RateIn, user: User | None = Depends(optional_user), x_device_id: str | None = Header(None), db: Session = Depends(get_db)):
    """별점 (stars only). Not on your own tool."""
    p = _get_page(db, page_id)
    if not p.doc.get("approved"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "마켓에 없는 도구예요")
    if user and p.owner_id == user.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "내가 만든 도구에는 별점을 줄 수 없어요")
    rater = _rater(user, x_device_id)
    row = db.query(Rating).filter(Rating.page_id == page_id, Rating.rater == rater).first()
    if row:
        row.stars = body.stars
    else:
        db.add(Rating(page_id=page_id, rater=rater, stars=body.stars))
    db.commit()
    return _ratings(db, page_id, rater)


@router.get("/makers/{user_id}", tags=["sharing"])
def maker(user_id: str, viewer: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """만든 사람 프로필: who they are, their tools on the 마켓, followers. No contact info, no messages."""
    u = db.get(User, user_id)
    if not u:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "프로필을 찾을 수 없어요")
    tools = _market_tools(db, u.id)
    followers = db.query(Follow).filter(Follow.maker_id == u.id).count()
    following = bool(viewer and db.query(Follow).filter(Follow.maker_id == u.id, Follow.follower_id == viewer.id).first())
    following_n = db.query(Follow).filter(Follow.follower_id == u.id).count()
    return {"maker": person(u), "tools": tools, "followers": followers, "followingCount": following_n, "taken": sum(t["copies"] for t in tools), "following": following, "me": bool(viewer and viewer.id == u.id)}


@router.post("/makers/{user_id}/follow", tags=["sharing"])
def follow(user_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if user_id == user.id or not db.get(User, user_id):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "팔로우할 수 없어요")
    if not db.query(Follow).filter(Follow.maker_id == user_id, Follow.follower_id == user.id).first():
        db.add(Follow(follower_id=user.id, maker_id=user_id))
        db.commit()
    return {"following": True, "followers": db.query(Follow).filter(Follow.maker_id == user_id).count()}


@router.delete("/makers/{user_id}/follow", tags=["sharing"])
def unfollow(user_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.query(Follow).filter(Follow.maker_id == user_id, Follow.follower_id == user.id).delete()
    db.commit()
    return {"following": False, "followers": db.query(Follow).filter(Follow.maker_id == user_id).count()}


@router.get("/makers/{user_id}/people", tags=["sharing"])
def maker_people(user_id: str, kind: Literal["followers", "following"] = "followers", db: Session = Depends(get_db)):
    """팔로워 / 팔로잉 목록 (profiles only: face, nickname, @아이디)."""
    rows = db.query(Follow).filter(Follow.maker_id == user_id) if kind == "followers" else db.query(Follow).filter(Follow.follower_id == user_id)
    ids = [f.follower_id if kind == "followers" else f.maker_id for f in rows.order_by(Follow.created_at.desc())]
    users = {u.id: u for u in db.query(User).filter(User.id.in_(ids))} if ids else {}
    return [person(users[i]) for i in ids if i in users]


@router.get("/following", tags=["sharing"])
def following_list(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """makers I follow (for the 마켓's 팔로우한 사람 row)"""
    ids = [f.maker_id for f in db.query(Follow).filter(Follow.follower_id == user.id)]
    return [person(u) for u in db.query(User).filter(User.id.in_(ids))] if ids else []


@router.get("/join/{token}", response_class=HTMLResponse, include_in_schema=False)
def join_landing(token: str):
    """Web fallback for the invite link: opens the app, or the App Store when it isn't installed."""
    s = get_settings()
    app_link = f"{s.app_scheme}://join/{escape(token)}"
    return f"""<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>seyo 초대</title><style>body{{margin:0;font-family:-apple-system,sans-serif;background:#F6F1CC;color:#1D1D1F;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center}}a{{display:inline-block;margin:8px;padding:16px 28px;border-radius:28px;background:#1D1D1F;color:#fff;text-decoration:none}}</style></head>
<body><main><h1>함께 쓰자는 초대가 왔어요</h1><p>seyo에서 열면 바로 같이 쓸 수 있어요.</p>
<a href="{app_link}">seyo에서 열기</a><br><a href="{escape(s.app_store_url)}" style="background:transparent;color:#1D1D1F">앱이 없다면 App Store</a></main>
<script>location.href={app_link!r};</script></body></html>"""


# ───────── AI ─────────


class GenerateIn(BaseModel):
    prompt: str = Field(min_length=1, max_length=1000)


class EditIn(BaseModel):
    page: dict[str, Any]
    command: str = Field(min_length=1, max_length=500)


def _month_used(db: Session, user: User) -> int:
    month = _kst_day()[:7]
    return int(db.query(func.coalesce(func.sum(AiUsage.edits), 0)).filter(AiUsage.user_id == user.id, AiUsage.day.like(f"{month}-%")).scalar() or 0)


def _user_limit(user: User) -> int:
    s = get_settings()
    return s.plus_ai_edits_per_month if user.is_plus() else s.free_ai_edits_per_month


def _count_edit(db: Session, user: User) -> int:
    """Counts one AI use (generate or edit) and returns how many are left this month."""
    limit, used = _user_limit(user), _month_used(db, user)
    if used >= limit:
        msg = "이번 달 쓸 수 있는 만큼 다 썼어요. 다음 달 1일에 다시 채워져요" if user.is_plus() else f"이번 달 무료 AI {limit}번을 다 썼어요. 다음 달 1일에 다시 채워져요"
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, msg)
    row = db.get(AiUsage, (user.id, _kst_day()))
    if row is None:
        row = AiUsage(user_id=user.id, day=_kst_day(), edits=0)
        db.add(row)
    row.edits += 1
    db.commit()
    return limit - used - 1


def _take_smart(db: Session, user: User) -> bool:
    """A plus user's new page runs on the stronger model while this month's count is under the cap."""
    month = _kst_day()[:7]
    used = int(db.query(func.coalesce(func.sum(AiUsage.smart), 0)).filter(AiUsage.user_id == user.id, AiUsage.day.like(f"{month}-%")).scalar() or 0)
    if used >= get_settings().plus_smart_creates_per_month:
        return False
    row = db.get(AiUsage, (user.id, _kst_day()))
    if row is None:
        row = AiUsage(user_id=user.id, day=_kst_day(), edits=0, smart=0)
        db.add(row)
    row.smart = (row.smart or 0) + 1
    db.commit()
    return True


def _month_left(db: Session, user: User) -> int:
    left = _user_limit(user) - _month_used(db, user)
    if left <= 0:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "이번 달 쓸 수 있는 만큼 다 썼어요")
    return left


def _refund_user(db: Session, user: User) -> None:
    """The edit didn't change anything: give the use back."""
    row = db.get(AiUsage, (user.id, _kst_day()))
    if row and row.edits > 0:
        row.edits -= 1
        db.commit()


@router.get("/ai/usage", tags=["ai"])
def ai_usage(user: User = Depends(current_user), db: Session = Depends(get_db)):
    limit = _user_limit(user)
    return {"limit": limit, "left": max(0, limit - _month_used(db, user)), "period": "month"}


@router.post("/ai/generate", tags=["ai"])
async def ai_generate(body: GenerateIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    _ai_guard(db, request, user, None)
    left = _count_edit(db, user)
    page, steps, follow_ups, source = await ai.generate(body.prompt)
    return {"page": page, "steps": steps, "followUps": follow_ups, "source": source, "left": left}


@router.post("/ai/edit", tags=["ai"])
async def ai_edit(body: EditIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    _ai_guard(db, request, user, None)
    left = _count_edit(db, user)
    r = await ai.edit(body.page, body.command)
    if r["page"] is None:
        _refund_user(db, user)
        left += 1
    return {**r, "left": left}


class AppIn(BaseModel):
    prompt: str = Field(min_length=1, max_length=1000)
    html: str | None = Field(None, max_length=code.MAX_HTML)
    name: str | None = Field(None, max_length=40)
    # repair mode: the app reported this runtime error; the server writes the request itself
    error: str | None = Field(None, max_length=300)
    # a fixed-block page to rebuild as a code app (the block editor couldn't do the request)
    page: dict[str, Any] | None = None
    # photos attached to the request (shrunk JPEG data URLs): a design reference by default
    images: list[str] = Field(default_factory=list, max_length=code.MAX_IMAGES)
    # the screen this page is made for (the user picks it when making the page)
    device: Literal["portrait", "landscape", "phone", "tablet"] | None = None


@router.post("/ai/app", tags=["ai"])
async def ai_app(
    body: AppIn,
    request: Request,
    user: User | None = Depends(optional_user),
    x_device_id: str | None = Header(None),
    db: Session = Depends(get_db),
):
    """바이브 코딩: create (no html), edit (html), or convert a block page (page) into a code app.
    NDJSON stream, see app/code.py. Before login it runs on the onboarding tries."""
    if not code.available():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "지금은 AI를 쓸 수 없어요")
    _ai_guard(db, request, user, x_device_id)
    repair = bool(body.error and body.html)
    images = [] if repair else [u for u in body.images if u.startswith("data:image/") and len(u) <= code.MAX_IMAGE_CHARS]
    prompt = code.repair_prompt(body.error, body.html) if repair else body.prompt
    # paid: new pages on Sonnet up to the monthly cap; edits, free and guests: Haiku
    plus = bool(user and user.is_plus() and not repair and not body.html and _take_smart(db, user))
    if user is None:
        left, refund = _guest_take(db, request, x_device_id, free=repair, create=not body.html and not body.page)
    else:
        # fixing a crash the AI caused doesn't use up a try
        left = _month_left(db, user) if repair else _count_edit(db, user)
        uid = user.id

        def refund() -> None:
            with SessionLocal() as s:
                u = s.get(User, uid)
                if u:
                    _refund_user(s, u)

    async def events():
        ok = False
        async for line in code.run(prompt, body.html, body.name, None if body.html else body.page, images, plus=plus, device=body.device):
            ev = json.loads(line)
            if ev["t"] == "done":
                ok = ev.get("html") is not None
                u = ev.pop("usage", None)
                if u:
                    log.info("ai/app tokens %s", u)
                ev["left"] = left if ok or repair else left + 1
                line = json.dumps(ev, ensure_ascii=False) + "\n"
            yield line
        if not ok and not repair:  # failed: give the try back
            refund()

    return StreamingResponse(events(), media_type="application/x-ndjson", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ───────── AI during onboarding (no account yet) ─────────


def _client_ip(request: Request) -> str:
    return guard.client_ip(request)


def _ai_guard(db: Session, request: Request, user: User | None, device_id: str | None) -> None:
    """Every AI call: burst limits (IP + person), then the service's daily budget."""
    guard.burst(request, user.id if user else (device_id or None))
    guard.budget(db, _kst_day())


def _guest_row(db: Session, kind: str, key: str, day: str = "") -> GuestUsage:
    row = db.get(GuestUsage, (kind, key, day))
    if row is None:
        row = GuestUsage(kind=kind, key=key, day=day, edits=0)
        db.add(row)
    return row


def _guest_device(device_id: str | None) -> str:
    if not device_id or not (8 <= len(device_id) <= 64) or not device_id.replace("-", "").replace("_", "").isalnum():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "잠시 후 다시 해 주세요")
    return device_id


class PinIn(BaseModel):
    url: str = Field(min_length=10, max_length=300)


@router.post("/ref/pinterest", tags=["ai"])
async def ref_pinterest(body: PinIn):
    """A pasted Pinterest pin link → its image (data URL), attached to the request as a reference.
    Only Pinterest hosts are fetched (see app/pinterest.py)."""
    link = pinterest.find_link(body.url)
    if not link:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "핀터레스트 핀 링크를 붙여넣어 주세요")
    try:
        return {"image": await pinterest.pin_image(link)}
    except pinterest.PinError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e)) from None
    except httpx.HTTPError:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "핀터레스트에 연결하지 못했어요. 이미지를 복사해서 붙여넣어 주세요") from None


@router.get("/ai/guest/usage", tags=["ai"])
def ai_guest_usage(x_device_id: str | None = Header(None), db: Session = Depends(get_db)):
    s = get_settings()
    row = db.get(GuestUsage, ("device", _guest_device(x_device_id), ""))
    return {"limit": s.guest_ai_edits, "left": max(0, s.guest_ai_edits - (row.edits if row else 0)), "period": "trial"}


def _guest_take(db: Session, request: Request, device_id: str | None, free: bool = False, create: bool = False):
    """One onboarding try (device lifetime + IP daily). Returns (left, refund).
    `create`: making the first page — the onboarding's whole point — doesn't use one of the tries
    (GUEST_FREE_CREATES per device, still inside the IP daily cap); past that it's a normal try."""
    s = get_settings()
    dev_key, ip_key, day = _guest_device(device_id), _client_ip(request), _kst_day()
    # privacy policy: daily IP rows (abuse backstop) are kept for a year at most
    if random.random() < 0.01:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=365)).strftime("%Y-%m-%d")
        db.query(GuestUsage).filter(GuestUsage.kind == "ip", GuestUsage.day < cutoff).delete(synchronize_session=False)
    dev = _guest_row(db, "device", dev_key)
    ip = _guest_row(db, "ip", ip_key, day)
    taken: list[tuple[str, str, str]] = []
    if not free:
        made = _guest_row(db, "create", dev_key) if create else None
        if ip.edits >= s.guest_ai_edits_per_ip_per_day:
            db.rollback()
            raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "저장하고 시작하면 무료로 계속 만들 수 있어요")
        if made is not None and made.edits < s.guest_free_creates:
            made.edits += 1
            taken.append(("create", dev_key, ""))
        else:
            if dev.edits >= s.guest_ai_edits:
                db.rollback()
                raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "저장하고 시작하면 무료로 계속 바꿀 수 있어요")
            dev.edits += 1
            taken.append(("device", dev_key, ""))
        ip.edits += 1
        taken.append(("ip", ip_key, day))
    db.commit()
    left = max(0, s.guest_ai_edits - dev.edits)

    def refund() -> None:
        with SessionLocal() as s2:
            for key in taken:
                row = s2.get(GuestUsage, key)
                if row and row.edits > 0:
                    row.edits -= 1
            s2.commit()

    return left, refund


@router.post("/ai/guest/edit", tags=["ai"])
async def ai_guest_edit(body: EditIn, request: Request, x_device_id: str | None = Header(None), db: Session = Depends(get_db)):
    """말로 고치기 in the onboarding tutorial. Free tries per install, then 저장하고 시작하기 (login)."""
    _ai_guard(db, request, None, x_device_id)
    s = get_settings()
    dev = _guest_row(db, "device", _guest_device(x_device_id))
    ip = _guest_row(db, "ip", _client_ip(request), _kst_day())
    if dev.edits >= s.guest_ai_edits or ip.edits >= s.guest_ai_edits_per_ip_per_day:
        db.rollback()
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "저장하고 시작하면 무료로 계속 바꿀 수 있어요")
    dev.edits += 1
    ip.edits += 1
    db.commit()
    r = await ai.edit(body.page, body.command)
    if r["page"] is None:  # nothing changed → the try is given back
        dev.edits -= 1
        ip.edits -= 1
        db.commit()
    return {**r, "left": max(0, s.guest_ai_edits - dev.edits)}


# ───────── billing ─────────


class AppleTransaction(BaseModel):
    signed_transaction: str = Field(description="StoreKit 2 Transaction.jwsRepresentation")


@router.post("/billing/apple", tags=["billing"])
def billing_apple(body: AppleTransaction, user: User = Depends(current_user), db: Session = Depends(get_db)):
    try:
        tx = verify_signed_transaction(body.signed_transaction)
    except BillingError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "구매를 확인하지 못했어요") from e
    row = db.get(Purchase, tx.original_transaction_id) or Purchase(original_transaction_id=tx.original_transaction_id, user_id=user.id, product_id=tx.product_id)
    row.expires_at, row.environment, row.updated_at = tx.expires_at, tx.environment, now()
    db.merge(row)
    if tx.expires_at and (not user.plus_until or tx.expires_at > user.plus_until):
        user.plus_until = tx.expires_at
    db.commit()
    return _me_out(user)


def _test_account(user: User) -> bool:
    """Made before TEST_PLUS_BEFORE, or listed in TEST_PLUS_USERS."""
    s = get_settings()
    if user.id in {u.strip() for u in s.test_plus_users.split(",") if u.strip()}:
        return True
    if not s.test_plus_before or not user.created_at:
        return False
    cutoff = datetime.fromisoformat(s.test_plus_before)
    made = user.created_at if user.created_at.tzinfo else user.created_at.replace(tzinfo=timezone.utc)
    return made < (cutoff if cutoff.tzinfo else cutoff.replace(tzinfo=timezone.utc))


@router.post("/billing/dev-plus", tags=["billing"], include_in_schema=False)
def billing_dev(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """구독 시작하기 without the App Store: anyone on a dev server; in prod, the team's test accounts."""
    if not get_settings().dev_billing and not _test_account(user):
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    user.plus_until = now() + timedelta(days=365)
    db.commit()
    return _me_out(user)


# ───────── devices (push) ─────────


class DeviceIn(BaseModel):
    expo_push_token: str = Field(pattern=r"^(ExponentPushToken|ExpoPushToken)\[.+\]$")


@router.post("/devices", status_code=204, tags=["push"])
def register_device(body: DeviceIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.merge(Device(token=body.expo_push_token, user_id=user.id))
    db.commit()
    return Response(status_code=204)


class AppStoreNotification(BaseModel):
    signedPayload: str


@router.post("/billing/apple/notifications", status_code=200, tags=["billing"])
def apple_notifications(body: AppStoreNotification, db: Session = Depends(get_db)):
    """App Store Server Notifications v2: renewals, expirations, refunds keep plus_until in sync."""
    try:
        payload = verify_apple_jws(body.signedPayload)
        tx = verify_signed_transaction(payload["data"]["signedTransactionInfo"])
    except (BillingError, KeyError) as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "invalid notification") from e
    row = db.get(Purchase, tx.original_transaction_id)
    if row is None:
        return {"ok": True, "matched": False}  # purchase not linked to a user yet; the app's /billing/apple call links it
    user = db.get(User, row.user_id)
    refunded = payload.get("notificationType") in ("REFUND", "REVOKE")
    row.expires_at = now() if refunded else tx.expires_at
    row.updated_at = now()
    if user:
        user.plus_until = row.expires_at
    db.commit()
    return {"ok": True, "matched": True}


class FeedbackIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    topic: Literal["edit", "request", "order"] = "edit"  # order = 주문 제작 후기; request = 세요에게 말하세요 (주문 제작, read by an engineer)
    context: dict[str, Any] = Field(default_factory=dict)


@router.post("/feedback", status_code=201, tags=["feedback"])
def send_feedback(body: FeedbackIn, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """후기 on 실험실 features, or a 주문 제작 request (세요에게 말하세요). Small context only (page name, what was asked) — never page data."""
    ctx = {k: str(v)[:300] for k, v in list(body.context.items())[:5]}
    db.add(Feedback(user_id=user.id if user else None, topic=body.topic, text=body.text.strip(), context=ctx))
    db.commit()
    return {"ok": True}


# ───────── 세요에게 말하세요 (주문 제작) ─────────

class OrderChatIn(BaseModel):
    messages: list[order.Msg] = Field(..., min_length=1, max_length=24)


def _check_images(msgs: list[order.Msg]) -> None:
    imgs = [u for m in msgs for u in m.images]
    if len(imgs) > 4 or any(not u.startswith("data:image/") or len(u) > 1_500_000 for u in imgs):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "사진은 4장까지 붙일 수 있어요")


@router.post("/order/chat", tags=["order"])
async def order_chat(
    body: OrderChatIn,
    request: Request,
    user: User | None = Depends(optional_user),
    x_device_id: str | None = Header(None),
    db: Session = Depends(get_db),
):
    """One turn of the 주문 제작 interview (small model; a fixed script when no model is set)."""
    if sum(1 for m in body.messages if m.role == "user") > 10:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "대화가 길어졌어요. 지금까지 내용으로 보내 주세요")
    if sum(len(m.text) for m in body.messages) > 16000:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "대화가 길어졌어요. 지금까지 내용으로 보내 주세요")
    _check_images(body.messages)
    # 개발 모드 only (DEV_LOGIN, which production refuses to start with): 'test' skips the interview
    if get_settings().dev_login and body.messages[-1].text.strip().lower() == "test":
        return order.Turn(reply="테스트 주문서를 만들었어요. 아래에서 보내 보세요.", done=True, title="테스트 주문", markdown=order.TEST_MARKDOWN).model_dump()
    who = user.id if user else _guest_device(x_device_id)
    _ai_guard(db, request, user, who)
    # turns per person per day (persisted), and per IP so new device ids don't reset it
    s = get_settings()
    rows = [_guest_row(db, "order", who, _kst_day()), _guest_row(db, "order-ip", _client_ip(request), _kst_day())]
    if rows[0].edits >= s.order_turns_per_day or rows[1].edits >= s.order_turns_per_day * 3:
        db.rollback()
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "오늘은 많이 이야기했어요. 내일 이어서 말해 주세요")
    for r in rows:
        r.edits += 1
    db.commit()
    return (await order.chat(body.messages)).model_dump()


class OrderIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=80)
    markdown: str = Field(..., min_length=1, max_length=8000)
    contact: str = Field("", max_length=120)  # optional: progress comes as an app notification and on the order screen
    images: list[str] = Field(default_factory=list, max_length=4)


def _review_notice(p: Page, user: User, db: Session) -> None:
    reminders.push_to(db, user.id, p.doc.get("name", "내 도구"), "마켓 심사를 신청했어요. 보통 1~2일 걸리고, 결과도 알림으로 알려 드려요", {"url": f"/page/{p.id}"})
    web = get_settings().public_web_url.rstrip("/")
    name = p.doc.get("name", "")
    # 심사 때는 적은 내용도 함께 봐요 (the market copy itself carries the tool only)
    state = (p.doc.get("main") or {}).get("state") or {}
    files = {"files[0]": (f"{p.id}-state.json", json.dumps(state, ensure_ascii=False, indent=1).encode("utf-8"), "application/json")} if state else None
    _discord(
        f"**마켓 심사 요청 · {name}**\n"
        f"올린 사람: {user.name} · 미리 보기 {web}/get/{p.id}\n"
        f"적은 내용: {'첨부 파일' if state else '아직 없음'}\n"
        f'통과/반려: `POST /admin/review/{p.id}` · body `{{"ok": true}}` (X-Admin-Token)',
        files,
    )


def _discord(content: str, files: dict | None = None) -> None:
    """Post to the seyo 운영 Discord channel (orders, 마켓 심사). Quietly skipped when not set."""
    url = get_settings().discord_order_webhook
    if not url:
        return
    def post(text: str, f: dict | None) -> httpx.Response:
        return httpx.post(url, data={"payload_json": json.dumps({"content": text[:1900], "allowed_mentions": {"parse": []}})}, files=f or None, timeout=30)

    try:
        r = post(content, files)
        if r.status_code >= 400:
            # Discord refuses big uploads (iPad photos are larger than web ones): say why, then send the text alone
            log.warning("discord webhook %s: %s", r.status_code, r.text[:300])
            if files:
                note = f"\n(첨부 {len(files)}개는 Discord가 받지 않았어요: {r.status_code}. 주문 원문은 DB `feedback`에 있어요)"
                r2 = post(content[: 1900 - len(note)] + note, None)
                if r2.status_code >= 400:
                    log.warning("discord webhook (text only) %s: %s", r2.status_code, r2.text[:300])
    except httpx.HTTPError as e:
        log.warning("discord webhook failed: %s", e)


def _to_discord(o: Feedback, images: list[str]) -> None:
    import base64

    head = (
        f"**새 주문 제작 요청 · {o.context.get('title', '')}**\n{'계정 `' + o.user_id + '`' if o.user_id else '로그인 없이'} · id `{o.id}`\n"
        f'진행 알리기: `POST /admin/orders/{o.id}` · body `{{"status": "seen" | "making" | "ready", "tool": "<page id>"}}` (X-Admin-Token)'
    )
    files = {"files[0]": (f"{o.id}.md", o.text.encode("utf-8"), "text/markdown")}
    for i, u in enumerate(images[:4]):
        meta, _, data = u.partition(",")
        ext = "png" if "png" in meta else "jpg"
        files[f"files[{i + 1}]"] = (f"ref-{i + 1}.{ext}", base64.b64decode(data), f"image/{ext}")
    _discord(head, files)


# 주문 제작 progress: sent (접수, cancellable) → seen (세요가 확인) → making → ready (a tool to 받기) | canceled
ORDER_LIVE = ("sent", "seen", "making")


def _order_out(o: Feedback) -> dict:
    c = o.context or {}
    return {
        "id": o.id,
        "title": c.get("title", ""),
        "markdown": o.text,
        "status": c.get("status", "sent"),
        "note": c.get("note", ""),
        "tool": c.get("tool"),
        "taken": bool(c.get("taken")),
        "createdAt": o.created_at.isoformat() if o.created_at else None,
    }


def _my_order(db: Session, order_id: str, user: User | None, key: str | None) -> Feedback:
    o = db.get(Feedback, order_id)
    if not o or o.topic != "request":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "주문을 찾을 수 없어요")
    mine = (user and o.user_id == user.id) or (key and key == (o.context or {}).get("key"))
    if not mine:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "주문을 찾을 수 없어요")
    return o


@router.post("/orders", status_code=201, tags=["order"])
def send_order(body: OrderIn, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """The finished 주문서 goes to the seyo team (stored, and posted to the Discord channel).
    One at a time: a new order waits until the last one is ready or canceled."""
    _check_images([order.Msg(role="user", images=body.images)])
    if user:
        live = [f for f in db.query(Feedback).filter(Feedback.topic == "request", Feedback.user_id == user.id) if (f.context or {}).get("status", "sent") in ORDER_LIVE]
        if live:
            raise HTTPException(status.HTTP_409_CONFLICT, "진행 중인 주문이 있어요. 끝나거나 취소한 뒤에 새로 말해 주세요")
    key = secrets.token_urlsafe(16)
    o = Feedback(
        user_id=user.id if user else None,
        topic="request",
        text=body.markdown.strip(),
        context={"title": body.title.strip(), "contact": body.contact.strip(), "photos": len(body.images), "status": "sent", "key": key},
    )
    db.add(o)
    db.commit()
    _to_discord(o, body.images)
    return {"ok": True, "id": o.id, "key": key}


@router.get("/orders/{order_id}", tags=["order"])
def get_order(order_id: str, x_order_key: str | None = Header(None), user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """How my 주문 is going. The orderer only (account, or the key given when it was sent)."""
    return _order_out(_my_order(db, order_id, user, x_order_key))


@router.post("/orders/{order_id}/cancel", tags=["order"])
def cancel_order(order_id: str, x_order_key: str | None = Header(None), user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """취소: only until 세요 has looked at it."""
    o = _my_order(db, order_id, user, x_order_key)
    if (o.context or {}).get("status", "sent") != "sent":
        raise HTTPException(status.HTTP_409_CONFLICT, "세요가 이미 확인한 주문이라 취소할 수 없어요")
    o.context = {**o.context, "status": "canceled"}
    db.commit()
    _discord(f"주문 취소 · {o.context.get('title', '')} · id `{o.id}`", None)
    return _order_out(o)


@router.post("/orders/{order_id}/taken", tags=["order"])
def order_taken(order_id: str, x_order_key: str | None = Header(None), user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    """받기 on a ready order (the app then shows the 후기 sheet once, and the order is finished)."""
    o = _my_order(db, order_id, user, x_order_key)
    if (o.context or {}).get("status") != "ready":
        raise HTTPException(status.HTTP_409_CONFLICT, "아직 준비되지 않은 주문이에요")
    o.context = {**o.context, "taken": True}
    db.commit()
    return _order_out(o)


class OrderStatusIn(BaseModel):
    status: Literal["seen", "making", "ready", "canceled"]
    note: str = Field("", max_length=300)
    tool: str | None = None  # ready: the tool (page id) the orderer can 받기


@router.post("/admin/orders/{order_id}", tags=["admin"])
def set_order_status(order_id: str, body: OrderStatusIn, x_admin_token: str | None = Header(None), db: Session = Depends(get_db)):
    """seyo team: move a 주문 along (확인 → 만드는 중 → 준비됨)."""
    tok = get_settings().admin_token
    if not tok or x_admin_token != tok:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "관리자만 할 수 있어요")
    o = db.get(Feedback, order_id)
    if not o or o.topic != "request":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "주문을 찾을 수 없어요")
    if body.status == "ready" and not body.tool:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "준비된 도구(tool)를 알려 주세요")
    o.context = {**o.context, "status": body.status, **({"note": body.note} if body.note else {}), **({"tool": body.tool} if body.tool else {})}
    db.commit()
    if o.user_id:
        title = o.context.get("title", "주문 제작")
        msg = {"seen": "세요가 주문을 확인했어요", "making": "세요가 만들기 시작했어요", "ready": "다 만들었어요! 받으러 오세요", "canceled": "주문이 취소됐어요"}[body.status]
        reminders.push_to(db, o.user_id, title, msg, {"url": "/order"})
    return _order_out(o)


class ReviewIn(BaseModel):
    ok: bool = True


@router.post("/admin/review/{page_id}", tags=["admin"])
def review_tool(page_id: str, body: ReviewIn, x_admin_token: str | None = Header(None), db: Session = Depends(get_db)):
    """마켓 심사: approve (shows on the 마켓) or reject (taken off) a published tool."""
    tok = get_settings().admin_token
    if not tok or x_admin_token != tok:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "관리자만 할 수 있어요")
    p = _get_page(db, page_id)
    p.doc = {**p.doc, "approved": body.ok, **({} if body.ok else {"published": False})}
    db.commit()
    name = p.doc.get("name", "내 도구")
    if body.ok:
        reminders.push_to(db, p.owner_id, name, "심사를 통과해 마켓에 올라갔어요! 이제 누구나 받아 쓸 수 있어요", {"url": f"/get/{p.id}"})
    else:
        reminders.push_to(db, p.owner_id, name, "이번에는 마켓에 올리지 못했어요. 고친 뒤 다시 심사를 요청해 주세요", {"url": f"/page/{p.id}"})
    return {"ok": True, "approved": body.ok}
