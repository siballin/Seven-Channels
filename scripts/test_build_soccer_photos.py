"""Tests for build_soccer_photos.py with fake Wikidata/Commons answers. Run: python3 scripts/test_build_soccer_photos.py"""

from datetime import date
import json
from pathlib import Path
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_soccer_photos as bs  # noqa: E402

FP = "http://commons.wikimedia.org/wiki/Special:FilePath/"


def fetcher(url, params):
    if "wikidata.org/w/api.php" in url:
        if params.get("list") == "search":
            assert "haswbstatement:P3681=1|P3681=2" in params["srsearch"], params
            return {"query": {"search": [{"title": "Q1"}, {"title": "Q99"}]}}
        assert params["ids"] == "Q1|Q99"
        claim = lambda value: {"mainsnak": {"datavalue": {"value": value}}}
        return {"entities": {"Q1": {"claims": {"P3681": [claim("1")], "P18": [claim("Erling Haaland 2023.jpg")]}},
                             "Q99": {"claims": {"P3681": [claim("999999")], "P18": [claim("Someone else.jpg")]}}}}
    if "wikidata" in url:
        query = params["query"]
        def row(item, image, birth, club, names):
            return {"player": {"value": f"http://www.wikidata.org/entity/{item}"}, "image": {"value": FP + image},
                    "birth": {"value": f"{birth}-01-01T00:00:00Z"}, "clubLabel": {"value": club}, "names": {"value": names}}
        return {"results": {"bindings": [
            row("Q10", "Evanilson.jpg", 1999, "AFC Bournemouth", "Evanilson|Francisco Evanilson de Lima Barbosa"),
            row("Q11", "Danny_Ward_A.jpg", 1993, "Leicester City F.C.", "Danny Ward"),      # namesake at another club
            row("Q12", "Danny_Ward_B.jpg", 1991, "Coventry City F.C.", "Danny Ward"),
            row("Q13", "Old_Jamie.jpg", 1975, "Brighton & Hove Albion F.C.", "James Milner|Jamie"),  # wrong age
            row("Q14", "Twin_1.jpg", 2000, "Arsenal F.C.", "Sam Twin"), row("Q15", "Twin_2.jpg", 2000, "Arsenal F.C.", "Sam Twin"),
        ]}}
    if "commons" in url:
        titles = params["titles"].split("|")
        return {"query": {"pages": {str(index): {"title": title, "imageinfo": [{"mime": "image/jpeg", "thumburl": f"https://upload.wikimedia.org/thumb/{title}",
                "descriptionurl": f"https://commons.wikimedia.org/wiki/{title}", "extmetadata": {"Artist": {"value": "<a>Jane Doe</a>"}, "LicenseShortName": {"value": "CC BY-SA 4.0"}}}]}
                for index, title in enumerate(titles)}}}
    raise AssertionError(url)


def main():
    assert bs.same_club("Manchester City", "Manchester City F.C.") and bs.same_club("Brighton & Hove Albion", "Brighton & Hove Albion F.C.")
    assert not bs.same_club("Manchester City", "Manchester United F.C.") and not bs.same_club("Coventry City", "Leicester City F.C.")
    assert bs.fold("Martin Ødegaard") == "martin degaard" or bs.fold("Martín Zubimendi") == "martin zubimendi"
    with tempfile.TemporaryDirectory() as folder:
        bs.PLAYERS = Path(folder)
        (bs.PLAYERS / "epl.json").write_text(json.dumps({
            "teams": {"382": {"name": "Manchester City"}, "349": {"name": "AFC Bournemouth"}, "388": {"name": "Coventry City"},
                      "331": {"name": "Brighton & Hove Albion"}, "359": {"name": "Arsenal"}},
            "players": [
                {"id": "1", "n": "Erling Haaland", "t": "382", "age": 26, "h": ""},          # ESPN id match
                {"id": "2", "n": "Evanilson", "t": "349", "age": 27, "h": ""},              # name + club
                {"id": "3", "n": "Danny Ward", "t": "388", "age": 35, "h": ""},             # namesake resolved by club
                {"id": "4", "n": "James Milner", "t": "331", "age": 40, "h": ""},           # name + club, but birth year doesn't fit
                {"id": "5", "n": "Sam Twin", "t": "359", "age": 26, "h": ""},               # two people: ambiguous, skipped
                {"id": "6", "n": "Has Photo", "t": "359", "age": 20, "h": "https://a.espncdn.com/x.png"},  # ESPN already has one
            ]}))
        out = bs.build(fetcher, log=lambda *args: None, today=date(2026, 12, 1))
    photos = out["players"]["epl"]
    assert set(photos) == {"1", "2", "3"}, photos
    assert photos["1"]["via"] == "ESPN id" and photos["2"]["via"] == "name and club"
    assert photos["3"]["src"].endswith("Danny Ward B.jpg"), photos["3"]
    assert photos["2"]["author"] == "Jane Doe" and photos["2"]["license"] == "CC BY-SA 4.0" and photos["2"]["page"].startswith("https://commons.wikimedia.org/")
    print("build_soccer_photos tests passed")


if __name__ == "__main__":
    main()
