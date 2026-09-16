#!/usr/bin/env python3
"""Run the parser eval corpus against one deployment and save the raw results.

    python3 evals/run.py <deployment-host-or-url> <label> [case ...]

Talks to the real /api/parse of a Vercel deployment, so what is measured is the
prompt and model that deployment actually serves — not a local reconstruction
of them. A bare host goes through `vercel curl`, which handles the preview
protection; a full https:// URL is called directly (production).

Cases and expected answers live in enquiries-local/eval/ (gitignored: they are
real customer enquiries with live pricing). Results land in
enquiries-local/eval/out/<label>/<case>.json for evals/score.test.ts to grade.
"""
import base64
import json
import pathlib
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
EVAL = ROOT / "enquiries-local" / "eval"
DIGEST = EVAL / "digest.txt"


def call(target: str, body: dict) -> dict:
    payload = EVAL / "_body.json"
    payload.write_text(json.dumps(body))
    if target.startswith("http"):
        cmd = ["curl", "-s", "-X", "POST", target.rstrip("/") + "/api/parse",
               "-H", "content-type: application/json",
               "--data", f"@{payload}", "--max-time", "180"]
    else:
        cmd = ["npx", "--yes", "vercel@59", "curl", "/api/parse",
               "--deployment", target, "--yes", "--",
               "-s", "-X", "POST", "-H", "content-type: application/json",
               "--data", f"@{payload}", "--max-time", "180"]
    out = subprocess.run(cmd, capture_output=True, text=True, cwd=ROOT).stdout
    try:
        return json.loads(out)
    except json.JSONDecodeError:
        return {"error": out[:400]}


def main() -> int:
    target, label = sys.argv[1], sys.argv[2]
    only = sys.argv[3:]
    cases = json.loads((EVAL / "cases.json").read_text())
    digest = DIGEST.read_text()
    outdir = EVAL / "out" / label
    outdir.mkdir(parents=True, exist_ok=True)

    for name, case in cases.items():
        if only and name not in only:
            continue
        body = {"digest": digest, "input": case.get("input", "")}
        if case.get("image"):
            data = base64.b64encode((EVAL / case["image"]).read_bytes()).decode()
            body["attachments"] = [{"kind": "image", "mediaType": "image/jpeg", "data": data}]
        started = time.time()
        res = call(target, body)
        secs = round(time.time() - started, 1)
        if "result" not in res:
            print(f"  {name}: FAILED {str(res)[:160]}")
            continue
        (outdir / f"{name}.json").write_text(json.dumps({
            "model": res.get("model"), "promptVersion": res.get("promptVersion"),
            "usage": res.get("usage"), "seconds": secs, "result": res["result"],
        }, indent=1))
        lines = len(res["result"].get("lines", []))
        print(f"  {name}: {lines} lines, {secs}s, {res.get('model')} {res.get('promptVersion')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
