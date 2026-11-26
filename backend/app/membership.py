"""Membership entitlements. Time-limited writing benefits, permanent chat grants."""
import calendar
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select

from app.models import User

PLAN_WORDS = {"free": 1000, "classic": 1500, "medium": 2000, "high": 3000}


def utcnow():
    return datetime.now(timezone.utc)


def active_plan(user, now=None):
    expires = getattr(user, "membership_expires_at", None)
    plan = getattr(user, "membership_plan", "free")
    return plan if expires and expires > (now or utcnow()) and plan in PLAN_WORDS else "free"


def membership_summary(user):
    plan = active_plan(user)
    return {"plan": plan, "expires_at": user.membership_expires_at,
            "word_limit": PLAN_WORDS[plan], "chat_credits": user.chat_credits,
            "chat_grants_total": user.chat_grants_total, "can_purchase": plan == "free"}


def validate_story(user, body):
    words = len(body.split())
    maximum = PLAN_WORDS[active_plan(user)]
    if not words:
        raise HTTPException(422, "Write something first.")
    if len(body) > 100_000:
        raise HTTPException(422, "This story is too large. Keep it under 100,000 characters.")
    if words > maximum:
        detail = f"Your {active_plan(user).title()} plan allows {maximum:,} words per post or confession."
        if active_plan(user) != "high":
            detail += " View plans for more space."
        raise HTTPException(422, detail)


def add_months(value, months):
    month = value.month - 1 + months
    year = value.year + month // 12
    month = month % 12 + 1
    return value.replace(year=year, month=month, day=min(value.day, calendar.monthrange(year, month)[1]))


def consume_chat_grants(db, user_ids):
    # All creation paths lock users in a stable order, inside the conversation transaction.
    users = db.scalars(select(User).where(User.id.in_(user_ids)).order_by(User.id)
                       .with_for_update().execution_options(populate_existing=True)).all()
    if len(users) != len(set(user_ids)) or any(user.chat_credits < 1 for user in users):
        raise HTTPException(409, "A participant has no new-chat credits left. View plans to add more chats.")
    for user in users:
        user.chat_credits -= 1
