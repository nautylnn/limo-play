"""Optional live-server check, including actual HLS decoding when FFmpeg exists.

Start Uvicorn, then: python scripts/smoke_streaming.py --url http://localhost:8000
No credentials or signed URLs are printed.
"""
import argparse
import asyncio
import json
import shutil
import subprocess
from urllib.parse import urljoin
from uuid import uuid4

import httpx
import websockets


async def main(base: str):
    async with httpx.AsyncClient(base_url=base, timeout=10) as http:
        auth = await http.post("/api/v2/auth/device", json={"installationId": str(uuid4())})
        auth.raise_for_status()
        token = auth.json()["accessToken"]
        response = await http.post("/api/v2/playback/token", headers={"Authorization": f"Bearer {token}"}, json={"assetId": "demo-pattern"})
        response.raise_for_status()
        source = response.json()["url"]
        master = await http.get(source)
        master.raise_for_status()
        variants = [line for line in master.text.splitlines() if line and not line.startswith("#")]
        ffmpeg = shutil.which("ffmpeg")
        for variant in variants:
            url = urljoin(source, variant)
            manifest = await http.get(url)
            manifest.raise_for_status()
            segment = next(line for line in manifest.text.splitlines() if line and not line.startswith("#"))
            data = await http.get(urljoin(url, segment))
            data.raise_for_status()
            if ffmpeg:
                result = subprocess.run([ffmpeg, "-v", "error", "-i", url, "-t", "2", "-f", "null", "-"], capture_output=True, timeout=30)
                if result.returncode:
                    raise RuntimeError(f"HLS decode failed for {variant} (URL omitted)")
            print(f"PASS HLS {variant}: manifest + segment" + (" + decode" if ffmpeg else " (FFmpeg not installed; decode skipped)"))

    room = "SMOKE-" + uuid4().hex[:8].upper()
    url = base.replace("http://", "ws://").replace("https://", "wss://") + f"/ws/v2/sessions/{room}"
    async with websockets.connect(url) as first, websockets.connect(url) as second:
        await first.send(json.dumps({"type": "auth", "token": token}))
        await first.recv()
        await second.send(json.dumps({"type": "auth", "token": token}))
        await first.recv()
        await second.recv()
        for version, (action, extra) in enumerate([
            ("load", {"itemId": "demo-pattern"}), ("play", {}),
            ("seek", {"positionMs": 35000}), ("pause", {}),
        ]):
            await first.send(json.dumps({"type": "command", "commandId": str(uuid4()), "expectedVersion": version, "action": action, **extra}))
            left = json.loads(await asyncio.wait_for(first.recv(), timeout=5))
            right = json.loads(await asyncio.wait_for(second.recv(), timeout=5))
            assert left == right and left["version"] == version + 1
            print(f"PASS two live WebSocket clients: {action}")
    print("Live server smoke check passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://localhost:8000")
    args = parser.parse_args()
    asyncio.run(main(args.url.rstrip("/")))
