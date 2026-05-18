import asyncio
from fastapi import FastAPI, File, UploadFile
from httpx import AsyncClient
import io

app = FastAPI()

@app.post("/api/triage")
async def triage_endpoint(xray: UploadFile = File(None)):
    xray_bytes = await xray.read() if xray else None
    return {"has_xray": bool(xray_bytes), "size": len(xray_bytes) if xray_bytes else 0}

async def test():
    async with AsyncClient(app=app, base_url="http://test") as client:
        # Test 1: no xray
        resp = await client.post("/api/triage")
        print("No xray:", resp.json())
        
        # Test 2: empty file uploaded
        files = {'xray': ('test.png', io.BytesIO(b''), 'image/png')}
        resp = await client.post("/api/triage", files=files)
        print("Empty file:", resp.json())
        
        # Test 3: valid file
        files = {'xray': ('test.png', io.BytesIO(b'fake_image_data'), 'image/png')}
        resp = await client.post("/api/triage", files=files)
        print("Valid file:", resp.json())

asyncio.run(test())
