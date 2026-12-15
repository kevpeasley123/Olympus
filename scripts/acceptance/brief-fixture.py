"""Controller for the hidden, synthetic debug window. No production database access."""
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time

root = Path(__file__).resolve().parents[2] / "output" / "native-brief-smoke"
fixture = (root / "fixture").resolve()
identity = "com.projectolympus.acceptance"
db = Path(os.environ["APPDATA"]) / identity / "olympus.sqlite"


def require(condition):
    if not condition:
        raise RuntimeError("Expected the dedicated local briefing acceptance profile")


class LaunchPending(Exception):
    """Only the first startup can briefly lack a launch row during migration."""


def check_db(c):
    require(db.resolve().parent == (Path(os.environ["APPDATA"]).resolve() / identity))
    require(db.resolve().name == "olympus.sqlite" and db.stat().st_nlink == 1)
    launch = c.execute(
        "SELECT payload_json FROM processing_logs WHERE event_type='acceptance-profile-launch' ORDER BY rowid DESC LIMIT 1"
    ).fetchone()
    if not launch:
        raise LaunchPending()
    payload = json.loads(launch[0])
    require(payload["identifier"] == identity and Path(payload["dir"]).resolve() == fixture)


def connect(mode="ro"):
    c = sqlite3.connect(db.resolve().as_uri() + "?mode=" + mode, uri=True, timeout=2)
    try:
        check_db(c)
    except Exception:
        c.close()
        raise
    return c


def seed(chat):
    require(re.fullmatch(r"test-[a-f0-9-]{36}", chat))
    run = "skill-" + chat
    result = {
        "brief": "The lab gives you six independent attempts.",
        "coverage": "Fictional test.",
        "items": [{"headline": "Workshop", "why": "Six seats.", "sources": [], "actionNeeded": False}],
    }
    # This synthetic row stands in for a model completion. Everything after
    # it, including saving, binding, reading and playing, goes through Tauri.
    c = connect("rw")
    with c:
        c.execute("""INSERT INTO agent_runs(id,skill_id,skill_version,engine,agent,status,output_json,finished_at)
                     VALUES(?,'opening-brief',1,'fixture','zeus','completed',?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))""",
                  (run,json.dumps(result)))
        binding = hashlib.sha256(f"brief/{run}\0{chat}".encode()).hexdigest()
        c.execute("INSERT INTO expectation_checks(check_id,run_id,passed,detail) VALUES('brief.requested',?,1,?)",
                  (run,binding))
        # Synthetic history in the dedicated WebView2 acceptance profile only.
        path = "Research/Workshops/Field notes.md"
        tool = "mcp__olympus__read_vault_note"
        c.executemany(
            """INSERT INTO agent_events(run_id,engine,agent,kind,summary,tool,path)
               VALUES(?,'fixture','research',?,?,?,?)""",
            [(run,"tool_call","Requested read of Field notes.md",tool,path),
             (run,"source_read","Read Field notes.md",tool,path),
             (run,"result","Finished",None,None)],
        )
    c.close()


require(Path(os.environ["OLYMPUS_ACCEPTANCE_DIR"]).resolve() == fixture)
marker = root / "last-row.txt"
if sys.argv[1:] == ["prepare"]:
    last = 0
    if db.exists():
        c = connect()
        last = c.execute("SELECT coalesce(max(rowid),0) FROM conversation_messages").fetchone()[0]
        c.close()
    else:
        require(not db.parent.exists() and not (Path(os.environ["LOCALAPPDATA"]) / identity).exists())
    marker.write_text(str(last),encoding="utf8")
    sys.exit(0)

require(sys.argv[1:] == ["observe"])
last = int(marker.read_text(encoding="utf8"))
start = time.monotonic()
seen = False
while time.monotonic() - start < 190:
    time.sleep(.5)
    if not db.is_file():
        continue
    try:
        c = connect()
        rows = c.execute("""SELECT rowid,content,conversation_id FROM conversation_messages
                            WHERE rowid>? AND conversation_id LIKE 'test-%' ORDER BY rowid""", (last,)).fetchall()
        c.close()
    except (sqlite3.OperationalError, LaunchPending):
        if not seen and time.monotonic()-start > 45:
            raise RuntimeError("No validated launch record for the acceptance profile")
        continue
    for last, content, chat in rows:
        if not re.fullmatch(r"test-[a-f0-9-]{36}",chat) or not content.startswith('{"stage":'):
            continue
        result = json.loads(content)
        stage = result["stage"]
        seen = True
        print(stage,round(time.monotonic()-start,2),flush=True)
        if stage == "seed":
            require(result["id"] == chat)
            seed(chat)
        if stage in ("pass","fail"):
            (root / "native-report.json").write_text(json.dumps(result,indent=2),encoding="utf8")
            print(result)
            sys.exit(0 if stage=="pass" else 1)
    if not seen and time.monotonic()-start>45:
        raise RuntimeError("No initial message from test window")
raise RuntimeError("No final receipt in the dedicated acceptance database")
