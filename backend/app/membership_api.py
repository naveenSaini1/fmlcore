"""Razorpay checkout and membership administration."""
import hashlib
import hmac
import json
import uuid
from typing import Literal

import requests
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.admin_api import admin_user
from app.config import settings
from app.db import get_db
from app.limiter import limit
from app.membership import PLAN_WORDS, active_plan, add_months, membership_summary, utcnow
from app.models import MembershipOrder, MembershipPlan, User
from app.same_sky_api import signed_in_user

router = APIRouter(tags=["membership"])
PlanCode = Literal["classic", "medium", "high"]


class SelectPlan(BaseModel):
    plan: PlanCode
    amount_paise: int
    months: int


class VerifyPayment(BaseModel):
    payment_id: str = Field(pattern=r"^pay_[A-Za-z0-9]+$", max_length=100)
    signature: str = Field(pattern=r"^[a-f0-9]{64}$")


class UpdatePlan(BaseModel):
    amount_paise: int = Field(ge=100, le=10_000_000)
    months: int = Field(ge=1, le=36)
    enabled: bool


def payment_ready():
    return bool(settings.razorpay_key_id and settings.razorpay_key_secret and settings.razorpay_webhook_secret
                and (not settings.is_production or settings.razorpay_key_id.startswith("rzp_live_")))


def provider(method, path, **kwargs):
    try:
        response = requests.request(method, f"https://api.razorpay.com/v1/{path}",
                                    auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
                                    timeout=(3, 8), allow_redirects=False, **kwargs)
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError):
        raise HTTPException(502, "Razorpay is unavailable. Please try again shortly.") from None


def signature_matches(secret, data, supplied):
    expected = hmac.new(secret.encode(), data, hashlib.sha256).hexdigest()
    return bool(secret and supplied.isascii() and hmac.compare_digest(expected, supplied))


def plan_out(plan):
    return {"code": plan.code, "amount_paise": plan.amount_paise, "months": plan.months,
            "chat_grant": plan.chat_grant, "word_limit": PLAN_WORDS[plan.code], "enabled": plan.enabled}


def order_out(order):
    return {key: getattr(order, key) for key in (
        "id", "plan", "amount_paise", "currency", "months", "chat_grant", "status",
        "created_at", "paid_at", "starts_at", "expires_at"
    )}


def lock_user(db, user_id):
    return db.scalar(select(User).where(User.id == user_id).with_for_update()
                     .execution_options(populate_existing=True))


def fulfill(db, order, payment):
    if payment.get("status") != "captured":
        return
    if (payment.get("order_id") != order.provider_order_id
            or payment.get("amount") != order.amount_paise or payment.get("currency") != order.currency
            or not payment.get("id")):
        raise HTTPException(409, "The payment does not match this order.")
    user = lock_user(db, order.user_id)
    db.refresh(order)
    if order.status in {"paid", "review"}:
        return
    now = utcnow()
    order.provider_payment_id = payment["id"]
    order.paid_at = now
    if active_plan(user, now) != "free":
        order.status = "review"
        order.review_reason = "Payment captured while another membership was active. Review for refund."
    else:
        order.status = "paid"
        order.starts_at = now
        order.expires_at = add_months(now, order.months)
        user.membership_plan = order.plan
        user.membership_expires_at = order.expires_at
        user.chat_credits += order.chat_grant
        user.chat_grants_total += order.chat_grant
    db.commit()


@router.get("/membership/plans")
def plans(db: Session = Depends(get_db)):
    return {"plans": [plan_out(p) for p in db.scalars(select(MembershipPlan).order_by(MembershipPlan.amount_paise))],
            "checkout_enabled": payment_ready()}


@router.get("/membership/me")
def membership(user: User = Depends(signed_in_user)):
    return membership_summary(user)


@router.post("/membership/orders")
def create_order(body: SelectPlan, request: Request, db: Session = Depends(get_db),
                 user: User = Depends(signed_in_user)):
    limit(request, "membership-order", max_hits=10, window_seconds=600)
    if not payment_ready():
        raise HTTPException(503, "Checkout is currently unavailable.")
    user = lock_user(db, user.id)
    if active_plan(user) != "free":
        raise HTTPException(409, "You can buy a plan after your current membership expires.")
    plan = db.get(MembershipPlan, body.plan)
    if not plan or not plan.enabled:
        raise HTTPException(409, "This plan is currently unavailable.")
    if (body.amount_paise, body.months) != (plan.amount_paise, plan.months):
        raise HTTPException(409, "The plan price or duration changed. Reload the plans and try again.")
    order = db.scalar(select(MembershipOrder).where(
        MembershipOrder.user_id == user.id, MembershipOrder.plan == plan.code,
        MembershipOrder.status == "created", MembershipOrder.amount_paise == plan.amount_paise,
        MembershipOrder.months == plan.months,
    ).order_by(MembershipOrder.created_at.desc()).limit(1))
    if order:
        payments = provider("GET", f"orders/{order.provider_order_id}/payments").get("items", [])
        captured = next((p for p in payments if p.get("status") == "captured"), None)
        if captured:
            fulfill(db, order, captured)
        elif any(p.get("status") == "authorized" for p in payments):
            return {**order_out(order), "status": "pending"}
    else:
        order = MembershipOrder(id=uuid.uuid4(), user_id=user.id, plan=plan.code, amount_paise=plan.amount_paise,
                                currency="INR", months=plan.months, chat_grant=plan.chat_grant)
        remote = provider("POST", "orders", json={"amount": order.amount_paise, "currency": "INR",
                                                  "receipt": order.id.hex, "partial_payment": False})
        if not remote.get("id") or remote.get("amount") != order.amount_paise or remote.get("currency") != "INR":
            raise HTTPException(502, "Razorpay could not create a matching order.")
        order.provider_order_id = remote["id"]
        db.add(order)
        db.commit()
    return {**order_out(order), "key_id": settings.razorpay_key_id, "provider_order_id": order.provider_order_id}


def owned_order(db, order_id, user_id):
    order = db.scalar(select(MembershipOrder).where(MembershipOrder.id == order_id,
                                                    MembershipOrder.user_id == user_id))
    if order is None:
        raise HTTPException(404, "Payment order not found.")
    return order


@router.post("/membership/orders/{order_id}/verify")
def verify(order_id: uuid.UUID, body: VerifyPayment, request: Request, db: Session = Depends(get_db),
           user: User = Depends(signed_in_user)):
    limit(request, "membership-verify", max_hits=30, window_seconds=600)
    order = owned_order(db, order_id, user.id)
    raw = f"{order.provider_order_id}|{body.payment_id}".encode()
    if not signature_matches(settings.razorpay_key_secret, raw, body.signature):
        raise HTTPException(400, "The payment signature could not be verified.")
    fulfill(db, order, provider("GET", f"payments/{body.payment_id}"))
    return order_out(order)


@router.get("/membership/orders/{order_id}")
def order_status(order_id: uuid.UUID, request: Request, db: Session = Depends(get_db), user: User = Depends(signed_in_user)):
    limit(request, "membership-status", max_hits=60, window_seconds=600)
    order = owned_order(db, order_id, user.id)
    if order.status == "created" and payment_ready():
        payments = provider("GET", f"orders/{order.provider_order_id}/payments").get("items", [])
        captured = next((payment for payment in payments if payment.get("status") == "captured"), None)
        if captured:
            fulfill(db, order, captured)
        elif payments and all(payment.get("status") == "failed" for payment in payments):
            return {**order_out(order), "status": "failed"}
    return order_out(order)


def process_webhook(db, payment):
    order = db.scalar(select(MembershipOrder).where(MembershipOrder.provider_order_id == payment["order_id"]))
    if order:
        fulfill(db, order, payment)


@router.post("/membership/razorpay/webhook")
async def webhook(request: Request, db: Session = Depends(get_db)):
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > 128_000:
            raise HTTPException(413, "Webhook body too large.")
        raw.extend(chunk)
    if not signature_matches(settings.razorpay_webhook_secret, raw, request.headers.get("x-razorpay-signature", "")):
        raise HTTPException(400, "Invalid webhook signature.")
    try:
        event = json.loads(raw)
        if event["event"] == "payment.captured":
            payment = event["payload"]["payment"]["entity"]
            if not payment["order_id"]:
                return {"ok": True}
            await run_in_threadpool(process_webhook, db, payment)
    except (ValueError, KeyError, TypeError):
        raise HTTPException(400, "Invalid webhook body.") from None
    return {"ok": True}


@router.get("/admin/membership/plans")
def admin_plans(db: Session = Depends(get_db), _: User = Depends(admin_user)):
    return plans(db)


@router.patch("/admin/membership/plans/{code}")
def admin_plan(code: PlanCode, body: UpdatePlan, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    plan = db.get(MembershipPlan, code)
    if not plan:
        raise HTTPException(404, "Plan not found.")
    for key, value in body.model_dump().items():
        setattr(plan, key, value)
    plan.updated_by_id = admin.id
    db.commit()
    return plan_out(plan)


@router.get("/admin/membership/orders")
def admin_orders(page: int = 1, db: Session = Depends(get_db), _: User = Depends(admin_user)):
    page = min(max(1, page), 10000)
    rows = db.execute(select(MembershipOrder, User).join(User, User.id == MembershipOrder.user_id)
                      .order_by(MembershipOrder.created_at.desc(), MembershipOrder.id.desc())
                      .offset((page - 1) * 50).limit(51)).all()
    return {"has_more": len(rows) > 50, "orders": [
        {**order_out(order), "username": user.username, "email": user.email,
         "current_plan": active_plan(user), "provider_order_id": order.provider_order_id,
         "provider_payment_id": order.provider_payment_id, "review_reason": order.review_reason}
        for order, user in rows[:50]
    ]}
