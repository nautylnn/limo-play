"""Validate the editable catalog without starting the server."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.events import load_catalog

if __name__ == "__main__":
    items = load_catalog()
    print(f"Valid catalog: {len(items)} events, {sum(len(item.sources) for item in items)} sources")
