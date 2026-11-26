import unittest
import uuid
from datetime import datetime, timezone
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.admin_api import admin_user
from app.config import settings
from app.db import engine, get_db
from app.main import app
from app.models import User, Post, Reaction, PostHistory, CommentHistory


class AdminActivityTests(unittest.TestCase):
    def setUp(self):
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.addCleanup(self.connection.close)
        self.addCleanup(self.transaction.rollback)
        self.db = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        self.addCleanup(self.db.close)
        self.users = []
        for _ in range(2):
            name = uuid.uuid4().hex[:16]
            user = User(username=name, username_lower=name, email=name + "@example.com")
            self.db.add(user)
            self.users.append(user)
        self.db.flush()
        app.dependency_overrides[get_db] = lambda: self.db
        app.dependency_overrides[admin_user] = lambda: self.users[0]
        self.addCleanup(app.dependency_overrides.clear)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self.url = f"/admin/users/{self.users[0].id}"

    def test_archives_filter_author_and_paginate_by_deletion(self):
        stamp = datetime.now(timezone.utc)
        for model in (PostHistory, CommentHistory):
            for user in [self.users[0], self.users[0], self.users[1]]:
                self.db.add(model(original_id=uuid.uuid4(), deleted_by=self.users[1].id,
                                  deleted_at=stamp, snapshot={"author_id": str(user.id), "body": "Saved text"}))
        self.db.flush()
        for kind in ("posts", "comments"):
            response = self.client.get(self.url + "/deleted", params={"kind": kind, "limit": 1})
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.headers["cache-control"], "private, no-store")
            first = response.json()
            second = self.client.get(self.url + "/deleted", params={"kind": kind, "limit": 1, "cursor": first["next_cursor"]}).json()
            self.assertNotEqual(first["items"][0]["id"], second["items"][0]["id"])
            self.assertIsNone(second["next_cursor"])
            self.assertEqual(first["items"][0]["body"], "Saved text")
        self.assertEqual(self.client.get(self.url + "/deleted?cursor=invalid").status_code, 400)

    def test_votes_include_target_story_and_only_requested_user(self):
        post = Post(author_id=self.users[1].id, body="Target story", category="Life", mood="happy", surface="confession")
        self.db.add(post)
        self.db.flush()
        for user in self.users:
            self.db.add(Reaction(user_id=user.id, post_id=post.id, type="same"))
        self.db.flush()
        response = self.client.get(self.url + "/votes")
        self.assertEqual(response.status_code, 200, response.text)
        items = response.json()["items"]
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["post_id"], str(post.id))
        self.assertEqual(items[0]["body"], "Target story")
        self.assertEqual(items[0]["reaction"], "same")

    def test_activity_requires_admin_authentication(self):
        del app.dependency_overrides[admin_user]
        with patch.object(settings, "admin_emails", self.users[0].email):
            for endpoint in ("deleted", "votes"):
                self.assertEqual(self.client.get(self.url + "/" + endpoint).status_code, 401)
