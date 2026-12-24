"""Check published documentation and the offline Chinese language resources."""
import json
from pathlib import Path
import re
import sys
import unittest
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools import build_rules
import review


class Content(unittest.TestCase):
    def test_document_links(self):
        for name in ("README", "RULES", "reports/README"):
            for lang, other in (("", ".zh-CN"), (".zh-CN", "")):
                path = ROOT / f"{name}{lang}.md"
                links = re.findall(r"\]\(([^)]+)\)", path.read_text(encoding="utf-8"))
                self.assertIn(f"{Path(name).name}{other}.md", links)
                for link in links:
                    url = urlsplit(link)
                    if url.scheme or not url.path:
                        continue
                    self.assertTrue((path.parent / unquote(url.path)).is_file(), (name, link))

    def test_rulebook(self):
        self.assertEqual(build_rules.generate(), build_rules.OUTPUT.read_text(encoding="utf-8"))
        def outline(path):
            source = path.read_text(encoding="utf-8")
            headers = re.findall(r"^(#{2,3}) ", source, flags=re.MULTILINE)
            tables = [[line.count("|") for line in block.splitlines()]
                      for block in source.split("\n\n") if block.startswith("|")]
            return headers, tables
        self.assertEqual(outline(ROOT / "RULES.md"), outline(build_rules.SOURCE))

    def test_static_language_resources(self):
        # Use assignments containing only JSON so the offline page needs no fetch.
        for path in (review.WEB / "locales").glob("*.js"):
            name = path.relative_to(review.WEB).as_posix()
            mime, data = review.request("/" + name)
            self.assertEqual(mime, "text/javascript")
            assignment = data.decode("utf-8").strip()
            match = re.fullmatch(r"const \w+ = (.+);", assignment, flags=re.DOTALL)
            self.assertIsNotNone(match, name)
            self.assertIsInstance(json.loads(match[1]), dict)

    def test_sample_matches_engine(self):
        data = (review.WEB / "sample.js").read_text(encoding="utf-8").strip()
        sample = json.loads(data.removeprefix("window.SAMPLE=").removesuffix(";"))
        self.assertEqual(sample, json.loads(review.request("/api/match?seed=42")[1]))


if __name__ == "__main__":
    unittest.main()
