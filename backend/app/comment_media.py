"""Built-in reactions. Clients submit IDs, never arbitrary media URLs."""
import json
from pathlib import Path

CATALOG = json.loads(Path(__file__).with_name("comment_media_catalog.json").read_text())
MEDIA_BY_ID = {item["id"]: item for item in CATALOG}
