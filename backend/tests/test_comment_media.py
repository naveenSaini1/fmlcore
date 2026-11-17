"""Comment attachments persist through the real API; all test writes roll back."""
import unittest
import uuid
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.comment_media import CATALOG
from app.db import engine, get_db
from app.main import app, current_user, optional_user
from app.models import User, Post, Comment


class CommentMediaTests(unittest.TestCase):
    def setUp(self):
        self.connection = engine.connect()
        self.transaction = self.connection.begin()
        self.db = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        name = "media_" + uuid.uuid4().hex[:10]
        self.user = User(id=uuid.uuid4(), username=name, username_lower=name,
                         email=name + "@example.com", password_hash="test")
        self.db.add(self.user)
        self.db.flush()
        self.post = Post(author_id=self.user.id, body="Reaction test", category="Life", mood="soft")
        self.db.add(self.post)
        self.db.flush()
        app.dependency_overrides[get_db] = lambda: self.db
        app.dependency_overrides[current_user] = lambda: self.user
        app.dependency_overrides[optional_user] = lambda: self.user
        self.client = TestClient(app)
        self.path = f"/posts/{self.post.id}/comments"

    def tearDown(self):
        app.dependency_overrides.clear()
        self.client.close()
        self.db.close()
        self.transaction.rollback()
        self.connection.close()

    def test_attachment_only_reply_text_and_delete(self):
        response = self.client.post(self.path, json={"media_id": "sticker-same-bro", "is_anonymous": True})
        self.assertEqual(response.status_code, 200, response.text)
        root = response.json()
        self.assertEqual(root["body"], "")
        self.assertIsNone(root["author"])
        self.assertEqual(root["media"]["id"], "sticker-same-bro")
        reply = self.client.post(self.path, json={"body": "  relatable  ", "parent_id": root["id"], "media_id": "gif-same-energy"})
        self.assertEqual(reply.status_code, 200, reply.text)
        self.db.expire_all()
        listed = self.client.get(self.path).json()["comments"][0]
        self.assertEqual(listed["media"]["id"], "sticker-same-bro")
        self.assertEqual(listed["replies"][0]["body"], "relatable")
        self.assertEqual(listed["replies"][0]["media"]["kind"], "gif")
        self.assertEqual(self.client.delete(f'/comments/{root["id"]}').status_code, 200)
        deleted = self.client.get(self.path).json()["comments"][0]
        self.assertTrue(deleted["is_deleted"])
        self.assertIsNone(deleted["media"])
        self.assertIsNone(self.db.get(Comment, uuid.UUID(root["id"])).media_id)
        plain = self.client.post(self.path, json={"body": "Still works"})
        self.assertEqual(plain.status_code, 200, plain.text)
        self.assertIsNone(plain.json()["media"])

    def test_invalid_empty_and_too_long_comments_are_rejected(self):
        for payload in [{}, {"body": "  "}, {"media_id": "https://example.com/a.gif"},
                        {"media_id": "unknown"}, {"body": "x" * 1001, "media_id": "sticker-same-bro"}]:
            with self.subTest(payload=str(payload)[:60]):
                self.assertEqual(self.client.post(self.path, json=payload).status_code, 422)

    def test_confessions_and_inaccessible_posts_keep_existing_visibility(self):
        self.post.surface = "confession"
        self.db.flush()
        self.assertEqual(self.client.post(self.path, json={"media_id": "gif-sending-hugs"}).status_code, 200)
        self.post.visibility = "private"
        self.db.flush()
        outsider = User(id=uuid.uuid4(), username="outsider", username_lower=uuid.uuid4().hex[:18],
                        email=uuid.uuid4().hex + "@example.com", password_hash="test")
        self.db.add(outsider)
        self.db.flush()
        app.dependency_overrides[current_user] = lambda: outsider
        self.assertEqual(self.client.post(self.path, json={"media_id": "sticker-same-bro"}).status_code, 404)

    def test_catalog_has_local_assets(self):
        self.assertEqual(self.client.get("/comment-media").json(), CATALOG)
        public = Path(__file__).resolve().parents[2] / "front-end/public"
        for media in CATALOG:
            if media["kind"] == "emoji":
                self.assertTrue(media["emoji"])
                continue
            self.assertTrue((public / media["url"].lstrip("/")).is_file())
            self.assertTrue((public / media["poster_url"].lstrip("/")).is_file())
