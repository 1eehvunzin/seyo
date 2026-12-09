import secrets
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def now() -> datetime:
    return datetime.now(timezone.utc)


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:16]}"


def new_token() -> str:
    return secrets.token_urlsafe(12)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (UniqueConstraint("provider", "provider_sub"),)

    id: Mapped[str] = mapped_column(String, primary_key=True, default=lambda: new_id("usr"))
    provider: Mapped[str] = mapped_column(String)  # apple | kakao | dev
    provider_sub: Mapped[str] = mapped_column(String)
    name: Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    plus_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paywall_seen: Mapped[bool] = mapped_column(default=False)
    # 만 14세 이상 + 약관 동의, asked once per account right after the first login
    agreed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # 프로필: a face (one emoji or letter), its color, and a one-line 소개 (shown on the 마켓)
    face: Mapped[str | None] = mapped_column(String, nullable=True)
    face_bg: Mapped[str | None] = mapped_column(String, nullable=True)
    bio: Mapped[str | None] = mapped_column(String, nullable=True)
    # @아이디: unique, like an Instagram handle (the nickname `name` may repeat); and a profile photo
    handle: Mapped[str | None] = mapped_column(String, nullable=True, unique=True, index=True)
    photo: Mapped[str | None] = mapped_column(String, nullable=True)  # small JPEG data URL

    def is_plus(self) -> bool:
        if not self.plus_until:
            return False
        until = self.plus_until if self.plus_until.tzinfo else self.plus_until.replace(tzinfo=timezone.utc)
        return until > now()


class Page(Base):
    """One page. `doc` is the app's page JSON (name, theme, top, main, side, memo, widget, ...)
    without the sharing fields, which live in columns so permissions can be enforced."""

    __tablename__ = "pages"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=lambda: new_id("page"))
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    doc: Mapped[dict] = mapped_column(JSON)
    invite_token: Mapped[str] = mapped_column(String, unique=True, index=True, default=new_token)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    owner: Mapped[User] = relationship()
    memberships: Mapped[list["Membership"]] = relationship(cascade="all, delete-orphan", back_populates="page")


class Membership(Base):
    __tablename__ = "memberships"

    page_id: Mapped[str] = mapped_column(ForeignKey("pages.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    page: Mapped[Page] = relationship(back_populates="memberships")
    user: Mapped[User] = relationship()


class AiUsage(Base):
    """Daily count of AI edits per user, for the free-plan limit."""

    __tablename__ = "ai_usage"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[str] = mapped_column(String, primary_key=True)  # YYYY-MM-DD (KST)
    edits: Mapped[int] = mapped_column(Integer, default=0)
    # plus: new pages made on the stronger model (Sonnet); monthly cap, then the free model
    smart: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class GuestUsage(Base):
    """AI edits during onboarding, before there is an account.

    kind="device": key = the app's install id, day = "" (lifetime count).
    kind="ip": key = client IP, day = KST date (daily backstop against id resets).
    kind="create": key = install id — first pages made in onboarding (free, see GUEST_FREE_CREATES).
    """

    __tablename__ = "guest_usage"

    kind: Mapped[str] = mapped_column(String, primary_key=True)
    key: Mapped[str] = mapped_column(String, primary_key=True)
    day: Mapped[str] = mapped_column(String, primary_key=True, default="")
    edits: Mapped[int] = mapped_column(Integer, default=0)


class Purchase(Base):
    __tablename__ = "purchases"

    original_transaction_id: Mapped[str] = mapped_column(String, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[str] = mapped_column(String)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    environment: Mapped[str] = mapped_column(String, default="Sandbox")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Device(Base):
    """Expo push token for reminders (밤 9시 알림, 다시 풀기 알림)."""

    __tablename__ = "devices"

    token: Mapped[str] = mapped_column(String, primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Feedback(Base):
    """후기: what people say about 실험실 features (말로 고치기). Anyone can send; account if logged in."""

    __tablename__ = "feedback"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=lambda: new_id("fb"))
    user_id: Mapped[str | None] = mapped_column(String, nullable=True)
    topic: Mapped[str] = mapped_column(String, default="edit")
    text: Mapped[str] = mapped_column(String)
    context: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Follow(Base):
    """팔로우: follow a maker to see their tools. One-way, no messages (seyo has no DMs)."""

    __tablename__ = "follows"
    __table_args__ = (UniqueConstraint("follower_id", "maker_id"),)

    id: Mapped[str] = mapped_column(String, primary_key=True, default=lambda: new_id("fl"))
    follower_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    maker_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Rating(Base):
    """별점 for a 마켓 tool (1–5, stars only, no text). One per person: account, or device before login."""

    __tablename__ = "ratings"
    __table_args__ = (UniqueConstraint("page_id", "rater"),)

    id: Mapped[str] = mapped_column(String, primary_key=True, default=lambda: new_id("rt"))
    page_id: Mapped[str] = mapped_column(ForeignKey("pages.id", ondelete="CASCADE"), index=True)
    rater: Mapped[str] = mapped_column(String)  # "u:<user id>" or "d:<device id>"
    stars: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Comment(Base):
    """피그마식 버블 댓글: a pin at (x, y) on a shared page (fractions of its width/height) and a
    thread under it (`parent_id`). Only people on the page see them."""

    __tablename__ = "comments"

    id: Mapped[str] = mapped_column(String, primary_key=True, default=lambda: new_id("cm"))
    page_id: Mapped[str] = mapped_column(ForeignKey("pages.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    parent_id: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    x: Mapped[float] = mapped_column(default=0.0)
    y: Mapped[float] = mapped_column(default=0.0)
    text: Mapped[str] = mapped_column(String)
    resolved: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    user: Mapped["User"] = relationship()
