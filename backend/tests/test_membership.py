"""Exercise Stage 14 against PostgreSQL with Razorpay's responses simulated."""
import hashlib
import hmac
import json
import unittest
import uuid
from datetime import timedelta
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.chat.service import get_or_create_same_sky_conversation, send_message
from app.config import settings
from app.db import engine, get_db
from app.main import app
from app.membership import active_plan, validate_story, utcnow
from app.models import MembershipPlan, SameSkyMatch, User
from app.same_sky_api import signed_in_user
from app.security import COOKIE, make_token


class MembershipTests(unittest.TestCase):
    def setUp(self):
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.addCleanup(self.connection.close)
        self.addCleanup(self.transaction.rollback)
        self.ids = sorted([uuid.uuid4() for _ in range(3)])
        with self.session() as db:
            medium = db.get(MembershipPlan, "medium")
            medium.amount_paise = 15000
            medium.months = 1
            medium.chat_grant = 2
            medium.enabled = True
            for user_id in self.ids:
                name = user_id.hex[:16]
                db.add(User(id=user_id, username=name, username_lower=name, email=name + "@example.com"))
            db.commit()
        self.user_id = self.ids[0]
        def db_override():
            with self.session() as db:
                yield db
        def user_override():
            with self.session() as db:
                return db.get(User, self.user_id)
        app.dependency_overrides.update({get_db: db_override, signed_in_user: user_override})
        self.addCleanup(app.dependency_overrides.clear)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        for name, value in {"razorpay_key_id": "rzp_test_local", "razorpay_key_secret": "local-key",
                            "razorpay_webhook_secret": "local-webhook", "app_env": "test"}.items():
            patcher = patch.object(settings, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def session(self):
        return Session(bind=self.connection, join_transaction_mode="create_savepoint")

    def test_captured_payment_grants_once_and_repurchases_after_expiry(self):
        payload = {"plan": "medium", "amount_paise": 15000, "months": 1}
        with patch("app.membership_api.provider", return_value={
            "id": "order_test1", "amount": 15000, "currency": "INR",
        }):
            stale = self.client.post("/membership/orders", json={**payload, "amount_paise": 1})
            self.assertEqual(stale.status_code, 409)
            response = self.client.post("/membership/orders", json=payload)
        self.assertEqual(response.status_code, 200, response.text)
        order_id = response.json()["id"]
        payment = {"id": "pay_test1", "order_id": "order_test1", "amount": 15000,
                   "currency": "INR", "status": "authorized"}
        verification = {"payment_id": payment["id"], "signature": hmac.new(
            b"local-key", b"order_test1|pay_test1", hashlib.sha256).hexdigest()}
        with patch("app.membership_api.provider", return_value=payment):
            response = self.client.post(f"/membership/orders/{order_id}/verify", json=verification)
        self.assertEqual(response.json()["status"], "created")
        payment["status"] = "captured"
        raw = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": payment}}}).encode()
        signature = hmac.new(b"local-webhook", raw, hashlib.sha256).hexdigest()
        path = "/membership/razorpay/webhook"
        self.assertEqual(self.client.post(path, content=raw).status_code, 400)
        for _ in range(2):
            self.assertEqual(self.client.post(path, content=raw, headers={
                "X-Razorpay-Signature": signature}).status_code, 200)
        state = self.client.get("/membership/me").json()
        self.assertEqual((state["plan"], state["chat_credits"], state["word_limit"]), ("medium", 3, 2000))
        self.assertEqual(self.client.post("/membership/orders", json=payload).status_code, 409)
        with self.session() as db:
            db.get(User, self.user_id).membership_expires_at = utcnow() - timedelta(days=1)
            db.commit()
        self.assertEqual(self.client.get("/membership/me").json()["chat_credits"], 3)
        with patch("app.membership_api.provider", return_value={
            "id": "order_test2", "amount": 15000, "currency": "INR",
        }):
            result = self.client.post("/membership/orders", json=payload).json()
        with patch("app.membership_api.provider", return_value={
            "items": [{**payment, "id": "pay_test2", "order_id": "order_test2"}],
        }):
            recovered = self.client.get(f"/membership/orders/{result['id']}")
        self.assertEqual(recovered.json()["status"], "paid")
        self.assertEqual(self.client.get("/membership/me").json()["chat_credits"], 5)

    def test_existing_conversation_needs_no_remaining_credit_or_active_membership(self):
        with self.session() as db:
            first, second, third = self.ids
            db.get(User, first).membership_plan = "high"
            db.get(User, first).membership_expires_at = utcnow() - timedelta(days=1)
            match, next_match = [
                SameSkyMatch(user_a_id=first, user_b_id=peer, initiated_by_id=first,
                             similarity_score=.8, safe_explanation="Test match")
                for peer in (second, third)
            ]
            db.add_all([match, next_match])
            db.flush()
            conv = get_or_create_same_sky_conversation(db, match.id, first, second)
            self.assertEqual(db.get(User, first).chat_credits, 0)
            self.assertEqual(get_or_create_same_sky_conversation(db, match.id, first, second).id, conv.id)
            with self.assertRaises(HTTPException):
                get_or_create_same_sky_conversation(db, next_match.id, first, third)
            self.assertEqual(db.get(User, third).chat_credits, 1)
            self.assertEqual(active_plan(db.get(User, first)), "free")
            self.assertEqual(send_message(db, conv.id, first, "Still writable")[0].content, "Still writable")

    def test_only_admin_can_change_plan_and_stale_quotes_are_rejected(self):
        url = "/admin/membership/plans/classic"
        settings_update = {"amount_paise": 12000, "months": 2, "enabled": True}
        self.client.cookies.set(COOKIE, make_token(self.user_id))
        with self.session() as db:
            admin_email = db.get(User, self.ids[1]).email
        with patch.object(settings, "admin_emails", admin_email):
            self.assertEqual(self.client.patch(url, json=settings_update).status_code, 403)
            self.client.cookies.set(COOKIE, make_token(self.ids[1]))
            response = self.client.patch(url, json=settings_update)
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual((response.json()["amount_paise"], response.json()["months"]), (12000, 2))
        with patch("app.membership_api.provider") as provider:
            stale = self.client.post("/membership/orders", json={
                "plan": "classic", "amount_paise": 10000, "months": 1,
            })
            self.assertEqual(stale.status_code, 409)
            provider.assert_not_called()

    def test_word_limit_uses_words_and_resets_after_expiry(self):
        with self.session() as db:
            user = db.get(User, self.user_id)
            validate_story(user, "longword " * 1000)
            with self.assertRaises(HTTPException):
                validate_story(user, "word " * 1001)
            user.membership_expires_at = utcnow() + timedelta(days=1)
            user.membership_plan = "high"
            validate_story(user, "word " * 3000)
            with self.assertRaises(HTTPException):
                validate_story(user, "word " * 3001)
