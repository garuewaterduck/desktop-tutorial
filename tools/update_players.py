"""Refresh players.json from the public Fantasy Premier League API (no key needed).

Keeps shirt numbers, names and photos already in players.json; fills `stats`
with Premier League numbers for Brighton (FPL team 5).
Run from the repo root:  python3 tools/update_players.py
"""
import json, re, time, unicodedata, urllib.request
from datetime import datetime, timezone, timedelta

BASE = "https://fantasy.premierleague.com/api/"
UA = {"User-Agent": "WhiteBirdData/1.0 (Brighton fan site)"}


def get(path):
    for i in range(3):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(BASE + path, headers=UA), timeout=30).read())
        except Exception:
            if i == 2:
                raise
            time.sleep(3)


def norm(t):
    t = unicodedata.normalize("NFKD", t or "").replace("ß", "ss").replace("ı", "i")
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z ]", " ", t).split()


def main():
    data = json.load(open("players.json"))
    boot = get("bootstrap-static/")
    team = next(t for t in boot["teams"] if t["name"].startswith("Brighton"))
    teams = {t["id"]: t["short_name"] for t in boot["teams"]}
    fpl = [e for e in boot["elements"] if e["team"] == team["id"]]
    cur = next((e for e in boot["events"] if e["is_current"]), None)

    def find(name):
        toks = norm(name)
        best, score = None, 0
        for e in fpl:
            cand = norm(e["first_name"] + " " + e["second_name"]) + norm(e["web_name"])
            s = sum(1 for t in toks if t in cand)
            if toks[-1] in cand:
                s += 2
            if s > score:
                best, score = e, s
        return best if score >= 3 else None

    next_fx = None
    for p in data["players"]:
        e = find(p["name"])
        if not e:
            p["stats"] = None
            continue
        s = get(f"element-summary/{e['id']}/")
        time.sleep(0.2)
        played = [h for h in s["history"] if h["minutes"] > 0]
        p["fplId"] = e["id"]
        p["stats"] = {
            "season": {
                "apps": len(played),
                "starts": sum(h["starts"] for h in s["history"]),
                "minutes": e["minutes"],
                "goals": e["goals_scored"],
                "assists": e["assists"],
                "yellow": e["yellow_cards"],
                "red": e["red_cards"],
                "homeApps": sum(1 for h in played if h["was_home"]),
                "awayApps": sum(1 for h in played if not h["was_home"]),
            },
            "plCareer": {
                "goals": sum(h["goals_scored"] for h in s["history_past"]) + e["goals_scored"],
                "assists": sum(h["assists"] for h in s["history_past"]) + e["assists"],
                "minutes": sum(h["minutes"] for h in s["history_past"]) + e["minutes"],
                "seasons": sum(1 for h in s["history_past"] if h["minutes"] > 0) + (1 if e["minutes"] else 0),
            },
            "status": e.get("news") or "",
        }
        if not next_fx and s.get("fixtures"):
            f = s["fixtures"][0]
            next_fx = {"gw": f["event"], "home": teams[f["team_h"]], "away": teams[f["team_a"]], "kickoff": f["kickoff_time"]}

    now = datetime.now(timezone.utc) + timedelta(hours=7)
    data["updated"] = now.strftime("%Y-%m-%d %H:%M")
    data["statsSource"] = "Fantasy Premier League (สถิติ Premier League เท่านั้น)"
    data["gw"] = cur["id"] if cur else None
    data["nextFixture"] = next_fx
    json.dump(data, open("players.json", "w"), ensure_ascii=False, indent=1)
    missing = [p["name"] for p in data["players"] if not p.get("stats")]
    print("updated", data["updated"], "GW", data["gw"], "next", next_fx, "no FPL match:", missing)


if __name__ == "__main__":
    main()
    # also refresh replay.json for the Replay tab (same FPL source)
    try:
        import importlib.util, os
        spec = importlib.util.spec_from_file_location("build_replay", os.path.join(os.path.dirname(__file__), "build_replay.py"))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        mod.main()
    except Exception as e:
        print("replay.json not updated:", e)
