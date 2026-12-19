"""Index building, with a fake embedding model so no download is needed.

    python -m unittest discover -s tests      (from apps/rag-service)
"""
import sys
import tempfile
import threading
import time
import types
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from movie_rag import MovieVectorStore  # noqa: E402

MOVIES = [
    {"title": "Laugh Out Loud", "genres": ["Comedy"], "status": "now_showing", "description": "A funny family film"},
    {"title": "Night Terror", "genres": ["Horror"], "status": "now_showing", "description": "A haunted house"},
]


class FakeModel:
    """Like SentenceTransformer: one row per text, and shape (0,) for no texts."""

    def encode(self, texts, **_):
        rows = [[1.0, 0.0] if "funny" in t.lower() else [0.0, 1.0] for t in texts]
        return np.array(rows, dtype="float32")


def make_store(folder):
    store = MovieVectorStore.__new__(MovieVectorStore)  # skip loading the real model
    store.persist_dir, store.index, store.metadata, store.bm25 = folder, None, [], None
    store.model = FakeModel()
    return store


class EmptyDatabase(unittest.TestCase):
    def test_starts_without_movies_then_indexes_them(self):
        with tempfile.TemporaryDirectory() as folder:
            store = make_store(folder)
            self.assertEqual(store.build_from_movies([]), 0)
            self.assertIsNone(store.index)  # reported as "not ready", so the API uses keyword search
            self.assertEqual(store.query("funny"), [])

            self.assertEqual(store.build_from_movies(MOVIES), 2)
            self.assertEqual(store.query("something funny", threshold=0.0)[0]["title"], "Laugh Out Loud")


class StartupAndRebuildTogether(unittest.TestCase):
    def test_model_is_loaded_once(self):
        try:
            import main
        except ImportError as e:
            self.skipTest(f"web framework not installed: {e}")
        loads = []

        class SlowRAG:
            def __init__(self, persist_dir):
                loads.append(persist_dir)
                time.sleep(0.2)

        with mock.patch.dict(sys.modules, {"movie_rag": types.SimpleNamespace(MovieRAG=SlowRAG)}), \
                mock.patch.object(main, "_rag", None):
            threads = [threading.Thread(target=main.get_rag) for _ in range(4)]
            [t.start() for t in threads]
            [t.join() for t in threads]
        self.assertEqual(len(loads), 1)


if __name__ == "__main__":
    unittest.main()
