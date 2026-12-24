"""Exercise the real manual engine and local HTTP handler using a recorded match."""
from http.client import HTTPResponse
from io import BytesIO
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import review


def record(game, observer):
    """Translate a complete replay into one observer's legal input."""
    def seat(player):
        return (player - observer) % 4

    shown = [[], [], [], []]
    for action in game["events"]:
        if action["type"] in ("show", "counter", "raise", "bid"):
            holder = shown[seat(action["seat"])]
            face = action["cards"][0]
            while holder.count(face) < len(action["cards"]):
                holder.append(face)
    moves = []
    for trick in game["tricks"]:
        for play in trick["plays"]:
            m = dict(seat=seat(play["seat"]), cards=play["cards"])
            if play["penalty"]:
                m.update(attempt=play["attempt"], penalty=play["penalty"])
            moves.append(m)
    return dict(levels=game["levels"][::-1] if observer % 2 else game["levels"],
                dealer=seat(game["dealer"]), trump=game["trump"], owner=seat(game["owner"]),
                hand=game["hands"][observer], shown=shown, moves=moves,
                kitty=game["kitty"] if observer == game["owner"] else [])


class Connection:
    """Supply the actual HTTP parser a byte stream without opening a network port."""
    def __init__(self, request):
        self.request = request
        self.output = bytearray()

    def makefile(self, *_):
        return BytesIO(self.request)

    def sendall(self, data):
        self.output.extend(data)


def post(data, path="/api/manual", content_type="application/json"):
    body = json.dumps(data).encode()
    raw = (f"POST {path} HTTP/1.0\r\nHost: localhost\r\nContent-Length: {len(body)}\r\n"
           f"Content-Type: {content_type}\r\n\r\n").encode() + body
    request = Connection(raw)
    with patch.object(review.Handler, "log_message"):
        review.Handler(request, ("127.0.0.1", 1), None)
    response = HTTPResponse(Connection(request.output))
    response.begin()
    return response.status, response.read()


class ManualRecord(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # The static fixture contains all seats. We deliberately send just one.
        sample = (review.WEB / "sample.js").read_text(encoding="utf8").strip()
        cls.games = json.loads(sample.removeprefix("window.SAMPLE=").removesuffix(";"))["games"]

    def test_whole_game_all_seats(self):
        for i, game in enumerate(self.games):
            for viewer in range(4):
                with self.subTest(game=i, seat=viewer):
                    data = record(game, viewer)
                    result = review.manual(data)
                    self.assertNotIn("error", result)
                    self.assertTrue(result["done"])
                    self.assertEqual(result["turn"], -1)
                    self.assertEqual(result["remaining"], [0]*4)
                    self.assertTrue({"kitty", "hands", "hand"}.isdisjoint(result))
                    self.assertIsNone(result["assessment"])
                    for field in ("score", "captured", "penalty", "multiplier", "bonus"):
                        self.assertEqual(result[field], game[field])
                    self.assertEqual(result["nextDealer"], (game["nextDealer"] - viewer) % 4)
                    levels = game["nextLevels"]
                    self.assertEqual(result["nextLevels"], levels[::-1] if viewer % 2 else levels)
                    self.assertEqual(len(result["tricks"]), len(game["tricks"]))
                    for j, (trick, original) in enumerate(zip(result["tricks"], game["tricks"])):
                        self.assertEqual(trick["start"], 4*j)
                        self.assertEqual(trick["size"], 4)
                        self.assertEqual(trick["winner"], (original["winner"] - viewer) % 4)
                        self.assertEqual(trick["leader"], (original["leader"] - viewer) % 4)
                        self.assertEqual(trick["points"], original["points"])
                        self.assertEqual(trick["score"], original["score"])

    def test_only_observable_prefix_is_used(self):
        game = self.games[0]
        data = record(game, (game["owner"] + 1) % 4)
        idx = next(i for i, m in enumerate(data["moves"]) if m["seat"] == 0 and i >= 8)
        self.assertFalse(data["kitty"])
        data["evalIndex"] = idx
        result = review.manual(data)
        prefix = data["moves"][:idx+1]
        self.assertEqual(result, review.manual(dict(data, moves=prefix)))
        self.assertEqual(result, review.manual(dict(data, moves=prefix + [None])))
        self.assertFalse(result["done"])
        rating = result["assessment"]
        options = rating["options"]
        self.assertTrue(any(o["ai"] for o in options))
        self.assertEqual(options[0]["cards"], sorted(prefix[-1].get("attempt", prefix[-1]["cards"])))
        self.assertTrue(all(0 <= o["success"] <= 100 for o in options))
        self.assertGreaterEqual(rating["stderr"], 0)
        self.assertGreater(rating["samples"], 1)
        self.assertAlmostEqual(rating["score"],
                               100 - max(o["success"] for o in options) + options[0]["success"], places=4)

    def test_only_final_owner_may_enter_a_bottom(self):
        g = self.games[0]
        owner = record(g, g["owner"])
        other = record(g, (g["owner"] + 1) % 4)
        self.assertIn("error", review.manual(dict(other, kitty=g["kitty"])))
        self.assertIn("error", review.manual(dict(owner, owner=-1)))
        self.assertIn("error", review.manual(dict(owner, evalIndex=-2, kitty=[])))
        assessment = review.manual(dict(owner, evalIndex=-2))
        self.assertEqual(assessment["assessment"]["options"][0]["cards"], sorted(g["kitty"]))
        self.assertEqual(assessment["tricks"], [])
        self.assertEqual(assessment["remaining"], [25]*4)

    def test_inputs(self):
        data = record(self.games[0], 0)
        for invalid in ({"hand": [0]*24}, {"hand": [0]*24 + [54]}, {"trump": True},
                        {"dealer": 4}, {"moves": [None]}, {"levels": [2, 4]},
                        {"shown": [[], []]}, {"evalIndex": len(data["moves"])}):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                review.manual(dict(data, **invalid))
        self.assertIn("error", review.manual(dict(data, hand=[1]*25)))
        i = next(i for i, m in enumerate(data["moves"]) if m["seat"] != 0)
        self.assertEqual(review.manual(dict(data, evalIndex=i))["index"], i)

    def test_post(self):
        data = record(self.games[0], 0)
        data["moves"] = []
        status, body = post(data)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), review.manual(data))
        status, body = post(dict(data, moves=[{"seat": (data["dealer"]+1)%4, "cards": [5]}]))
        self.assertEqual(status, 400)
        self.assertEqual(json.loads(body)["index"], 0)
        self.assertEqual(post(dict(data, hand=[-1]*25))[0], 400)
        self.assertEqual(post(data, content_type="text/plain")[0], 415)
        self.assertEqual(post(data, path="/invalid")[0], 404)


if __name__ == "__main__":
    unittest.main()
