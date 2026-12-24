import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import review
import train


class Review(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.match = json.loads(review.request("/api/match?seed=42")[1])

    def test_fresh_launch_opens_ai(self):
        with patch.object(review, 'ReviewServer') as server, patch.object(review.webbrowser, 'open') as opened:
            server.return_value.server_port = 12345
            review.serve(0, True)
            opened.assert_called_once_with('http://127.0.0.1:12345/')
        self.assertEqual(review.request('/'), review.request('/index.html'))

    def test_complete(self):
        m = self.match
        self.assertEqual(m["players"], ["ai", "base", "ai", "base"])
        self.assertEqual(m["games"][0]["levels"], [3, 3])
        self.assertEqual(m["games"][-1]["nextLevels"][m["winner"]], 15)
        self.assertEqual(m["model"], review.model_id())
        for i, g in enumerate(m["games"]):
            self.assertEqual(g["score"],g["captured"]+g["penalty"]+g["bonus"])
            if i:
                self.assertEqual(g["levels"],m["games"][i-1]["nextLevels"])
            for t in g["tricks"]:
                for p in t["plays"]:
                    self.assertEqual(p["attempt"],p["options"][0]["cards"])

    def test_fork(self):
        g = self.match["games"][1]
        option = g["tricks"][1]["plays"][0]["options"][1]["cards"]
        request = "/api/branch?seed=42&game=1&trick=1&play=0&"
        alternative = json.loads(review.request(request+"option=1")[1])
        manual = json.loads(review.request(request+"cards="+",".join(map(str,option)))[1])
        for field in ("initial","hands","bottom","kitty","events"):
            self.assertEqual(g[field],alternative[field])
        self.assertEqual(g["tricks"][0],alternative["tricks"][0])
        self.assertEqual(manual["tricks"][1]["plays"][0]["attempt"],option)
        self.assertEqual(manual["tricks"][2:],alternative["tricks"][2:])
        self.assertEqual(manual["score"],alternative["score"])
        with self.assertRaisesRegex(ValueError, "same suit"):
            review.request(request+"cards=0,0,0")
        with self.assertRaisesRegex(ValueError, "same number of cards"):
            review.request(request.replace("play=0","play=1")+"cards="+",".join(["1"]*25))

    def test_invalid_inputs(self):
        for bad in ("a=../../bad&seed=2","seed=-3","seed=99999999999999"):
            with self.assertRaises(ValueError):
                review.request("/api/match?"+bad)
        with self.assertRaises(FileNotFoundError):
            review.request("/../review.py")

    def test_paired_tournament(self):
        w = train.load(review.MODEL)
        model = review.MODEL.read_text().split()
        search = int(model[0])
        depth = int(model[-1]) if search else 4
        def run(threads):
            return train.batch("match",1230980,4,threads,[(w,train.BASE)],search,depth=depth)[0]
        self.assertEqual(run(1), run(2))
        identity = train.batch("match",1230980,4,2,[(w,w)],search,search,depth,depth)[0]
        self.assertEqual(identity["wins"],"1111")
        self.assertEqual(identity["level_gap"],0)


if __name__ == "__main__":
    unittest.main()
