"""Build replay.json for the Replay tab from the public Fantasy Premier League API.

For every Brighton Premier League match this season it stores who started,
minutes played (used to place substitutions), goals, assists, xG, xA, cards
and BPS per Brighton player. Timed events (goal minutes, red cards) are merged
from news.json `results` when a matching match exists there.
Run from the repo root:  python3 tools/build_replay.py
"""
import json, time, urllib.request
from datetime import datetime, timezone, timedelta

BASE = "https://fantasy.premierleague.com/api/"
UA = {"User-Agent": "WhiteBirdData/1.0 (Brighton fan site)"}
POS = {1: "GK", 2: "DF", 3: "MF", 4: "FW"}


def get(path):
    for i in range(3):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(BASE + path, headers=UA), timeout=30).read())
        except Exception:
            if i == 2:
                raise
            time.sleep(3)


def main():
    boot = get("bootstrap-static/")
    team = next(t for t in boot["teams"] if t["name"].startswith("Brighton"))
    short = {t["id"]: t["short_name"] for t in boot["teams"]}
    fixtures = [f for f in get("fixtures/") if team["id"] in (f["team_h"], f["team_a"]) and f["started"]]
    roster = {p.get("fplId"): p for p in json.load(open("players.json"))["players"] if p.get("fplId")}
    news = json.load(open("news.json"))
    results = news.get("results") or {}

    matches = {}
    for f in fixtures:
        home = short[f["team_h"]]
        away = short[f["team_a"]]
        m = {"fixture": f["id"], "gw": f["event"], "kickoff": f["kickoff_time"], "home": home, "away": away,
             "hs": f["team_h_score"], "as": f["team_a_score"], "finished": f["finished"], "minutes": f["minutes"],
             "players": [], "events": [], "eventsSource": ""}
        # timed events from news.json results (same teams, kickoff within 6 hours)
        for rid, r in results.items():
            if r.get("home") == home and r.get("away") == away and r.get("iso"):
                dt = abs(datetime.fromisoformat(r["iso"].replace("Z", "+00:00")) - datetime.fromisoformat(f["kickoff_time"].replace("Z", "+00:00")))
                if dt < timedelta(hours=6):
                    for g in r.get("goals", []):
                        m["events"].append({"t": "goal", "min": g.get("min"), "side": g.get("side"), "player": g.get("player"), "note": g.get("note", "")})
                    for c in r.get("reds", []):
                        m["events"].append({"t": "red", "min": c.get("min"), "side": c.get("side"), "player": c.get("player")})
                    m["eventsSource"] = r.get("source", "")
        # goals / red cards per player from FPL fixture stats (no minute); used when no timed source exists
        names = {e["id"]: e["web_name"] for e in boot["elements"]}
        if not m["events"]:
            for st in f.get("stats", []):
                kind = {"goals_scored": "goal", "own_goals": "og", "red_cards": "red"}.get(st["identifier"])
                if not kind:
                    continue
                for side_key, side in (("h", "H"), ("a", "A")):
                    for row in st[side_key]:
                        for _ in range(row["value"]):
                            if kind == "og":
                                m["events"].append({"t": "goal", "min": None, "side": "A" if side == "H" else "H", "player": names.get(row["element"], "?"), "note": "OG"})
                            else:
                                m["events"].append({"t": kind, "min": None, "side": side, "player": names.get(row["element"], "?"), "note": ""})
            if m["events"]:
                m["eventsSource"] = "Fantasy Premier League (ไม่มีนาที)"
        matches[f["id"]] = m

    brighton = [e for e in boot["elements"] if e["team"] == team["id"]]
    for e in brighton:
        s = get(f"element-summary/{e['id']}/")
        time.sleep(0.2)
        for h in s["history"]:
            m = matches.get(h["fixture"])
            if not m or h["minutes"] == 0:
                continue
            r = roster.get(e["id"], {})
            m["players"].append({
                "fplId": e["id"], "no": r.get("no"), "name": r.get("name") or f"{e['first_name']} {e['second_name']}",
                "short": e["web_name"], "pos": POS[e["element_type"]], "photo": r.get("photo"),
                "start": bool(h["starts"]), "minutes": h["minutes"], "goals": h["goals_scored"], "assists": h["assists"],
                "xg": float(h["expected_goals"]), "xa": float(h["expected_assists"]), "yellow": h["yellow_cards"],
                "red": h["red_cards"], "bps": h["bps"], "saves": h["saves"], "conceded": h["goals_conceded"],
            })

    out = sorted(matches.values(), key=lambda m: m["kickoff"], reverse=True)
    now = datetime.now(timezone.utc) + timedelta(hours=7)
    json.dump({"updated": now.strftime("%Y-%m-%d %H:%M"), "source": "Fantasy Premier League", "matches": out},
              open("replay.json", "w"), ensure_ascii=False, indent=1)
    print("replay.json:", len(out), "matches; latest", out[0]["home"], out[0]["hs"], "-", out[0]["as"], out[0]["away"] if out else "")


if __name__ == "__main__":
    main()
