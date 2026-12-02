import os
import sys
import json
import base64
import gc
import torch
import librosa
import numpy as np
import pickle
from typing import Optional
from fastapi import FastAPI, File, UploadFile, Form, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from transformers import AutoModel
import httpx
import re
import uuid

RECORDS_FILE = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data', 'patient_records.json')

def load_patient_records():
    os.makedirs(os.path.dirname(RECORDS_FILE), exist_ok=True)
    if not os.path.exists(RECORDS_FILE):
        return []
    try:
        with open(RECORDS_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception as e:
        print(f"Error loading records: {e}")
        return []

def save_patient_record(patient_id, name, age, pack_years, copd_score, report_content):
    records = load_patient_records()
    from datetime import datetime
    new_record = {
        "id": patient_id,
        "name": name,
        "age": age,
        "pack_years": pack_years,
        "copd_score": copd_score,
        "report_english": report_content,
        "translated_reports": {},
        "created_at": datetime.now().strftime("%Y-%m-%d %H:%M")
    }
    records.append(new_record)
    try:
        with open(RECORDS_FILE, 'w', encoding='utf-8') as f:
            json.dump(records, f, indent=2, ensure_ascii=False)
        print(f"Successfully saved record: {patient_id}")
    except Exception as e:
        print(f"Error saving record: {e}")

def update_patient_translation(patient_id, language, translated_text):
    records = load_patient_records()
    for rec in records:
        if rec["id"] == patient_id:
            rec["translated_reports"][language] = translated_text
            break
    try:
        with open(RECORDS_FILE, 'w', encoding='utf-8') as f:
            json.dump(records, f, indent=2, ensure_ascii=False)
        print(f"Successfully updated translation for: {patient_id} ({language})")
    except Exception as e:
        print(f"Error updating translation record: {e}")

# Add HeAR repo to path
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'hear')))
from python.data_processing import audio_utils

from rag import query_copd_guidelines
from prompts import build_copd_system_prompt, build_copd_user_prompt, compute_triage_tier

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

PROBE_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'models', 'copd_probe.pkl')
HEAR_MODEL_ID = os.environ.get("HEAR_MODEL_ID", "google/hear-pytorch")
WINDOW_SIZE = 32000  # 2 seconds at 16kHz
HOP_SIZE = 16000     # 1 second stride (50% overlap)

def run_sliding_window_inference(audio_path: str):
    """Runs sliding window inference using HeAR and the calibrated probe."""
    try:
        # Load audio at 16kHz
        y, sr = librosa.load(audio_path, sr=16000, mono=True)
        
        # Load HeAR model
        print("Loading HeAR model for inference...")
        hf_token = os.environ.get("HF_TOKEN")
        hear_model = AutoModel.from_pretrained(HEAR_MODEL_ID, token=hf_token, trust_remote_code=True)
        hear_model.eval()
        
        # Load the calibrated probe
        with open(PROBE_PATH, 'rb') as f:
            probe = pickle.load(f)
        
        probs = []
        num_chunks = max(1, (len(y) - WINDOW_SIZE) // HOP_SIZE + 1)
        
        print(f"  [Inference] Audio length: {len(y)} samples ({len(y)/16000:.2f}s)")
        print(f"  [Inference] Max Amplitude: {np.max(np.abs(y)):.4f}")
        print(f"  [Inference] Analyzing {num_chunks} windows...")
        
        for i in range(num_chunks):
            start = i * HOP_SIZE
            end = start + WINDOW_SIZE
            chunk = y[start:end]
            
            # Pad if last chunk is too short
            if len(chunk) < WINDOW_SIZE:
                chunk = np.pad(chunk, (0, WINDOW_SIZE - len(chunk)))
            
            # Preprocess for HeAR
            input_tensor = torch.from_numpy(chunk).unsqueeze(0)
            preprocessed = audio_utils.preprocess_audio(input_tensor)
            
            with torch.no_grad():
                outputs = hear_model(preprocessed)
                if hasattr(outputs, "pooler_output") and outputs.pooler_output is not None:
                    emb = outputs.pooler_output
                else:
                    emb = outputs[0].mean(dim=1)
                
                embedding = emb[0].cpu().numpy()
                
            # Get probability from probe (COPD is class 1)
            p_vec = probe.predict_proba([embedding])[0]
            prob = p_vec[1]
            probs.append(prob)
            
        # final_score = float(np.max(probs)) if probs else 0.0

        if not probs:
            final_score = 0.0
        else:
            # Aggregate sliding-window scores using median filtering to mitigate transient microphone spikes
            final_score = float(np.median(probs))
            
            # Log window probabilities for diagnostic traceability
            rounded_probs = [round(p, 2) for p in probs]
            print(f"  [Inference] Raw Window Scores: {rounded_probs}")
            print(f"  [Inference] Noise-Filtered Score (Median): {final_score:.4f}")

        print(f"  [Inference] Window Probs: {[f'{p:.2f}' for p in probs]}")
        print(f"  [Inference] Final Aggregated Score: {final_score:.4f}")
        
        # Explicit memory cleanup to prevent RAM/VRAM resource leaks
        print("Purging HeAR model from memory...")
        del hear_model
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
            
        return final_score
        
    except Exception as e:
        print(f"Inference Error: {e}")
        raise RuntimeError(f"Acoustic inference failed: {e}") from e


@app.post("/api/triage")
async def triage_endpoint(
    audio_file: UploadFile = File(...),
    xray_file: Optional[UploadFile] = File(None),
    name: str = Form(...),
    age: int = Form(...),
    pack_years: int = Form(...),
    target_language: str = Form(...)
):
    # Save audio temporarily with a unique ID to prevent multi-request parallel collisions
    unique_file_id = uuid.uuid4().hex[:6].upper()
    safe_filename = re.sub(r"[^\w\-.]", "_", os.path.basename(audio_file.filename or "audio"))
    temp_audio = f"temp_{unique_file_id}_{safe_filename}"
    with open(temp_audio, "wb") as buffer:
        buffer.write(await audio_file.read())
    
    xray_data = None
    if xray_file:
        xray_data = await xray_file.read()
    
    async def event_generator():
        try:
            # 1. Run Acoustic Inference
            yield f"data: {json.dumps({'status': 'acoustic', 'progress': 15, 'message': 'Running sliding-window acoustic triage (Google HeAR)...'})}\n\n"
            copd_score = run_sliding_window_inference(temp_audio)
            
            if os.path.exists(temp_audio):
                os.remove(temp_audio)
            
            # 2. Multi-Modal Image Ingestion
            yield f"data: {json.dumps({'status': 'visual', 'progress': 40, 'message': 'Processing radiographic imaging data...' if xray_data else 'No visual scan provided. Skipping...' })}\n\n"
            images = []
            if xray_data:
                b64_xray = base64.b64encode(xray_data).decode('utf-8')
                images.append(b64_xray)
            
            # 3. RAG Retrieval
            yield f"data: {json.dumps({'status': 'rag', 'progress': 65, 'message': 'Retrieving localized clinical guidelines from ChromaDB...' })}\n\n"
            rag_query = f"Clinical management of COPD for patient age {age} with {pack_years} pack-years smoking history."
            guidelines = query_copd_guidelines(rag_query)
            
            # 4. Prompt Orchestration
            yield f"data: {json.dumps({'status': 'llm', 'progress': 85, 'message': 'Generating clinical assessment using local Gemma 4 model...' })}\n\n"
            from datetime import datetime
            current_date = datetime.now().strftime("%Y-%m-%d %H:%M")
            
            triage_tier, triage_color, triage_action = compute_triage_tier(copd_score)
            system_prompt = build_copd_system_prompt(guidelines, target_language, current_date)
            user_prompt = build_copd_user_prompt(age, pack_years, copd_score, bool(images),
                                                  triage_tier, triage_color, triage_action)
            
            # Debug prints
            print(f"\n--- RAG CONTEXT RETRIEVED ({current_date}) ---")
            print(guidelines)
            print(f"-----------------------------\n")
            print(f"--- USER PROMPT SENT TO OLLAMA ---")
            print(user_prompt)
            print(f"----------------------------------\n")
            
            async with httpx.AsyncClient(timeout=None) as client:
                messages = [
                    {"role": "system", "content": system_prompt},
                ]
                
                if images:
                    messages.append({
                        "role": "user",
                        "content": "Please analyze the attached chest X-ray/CT for hyperinflation or flattened diaphragm and integrate with patient data.",
                        "images": images
                    })
                
                messages.append({"role": "user", "content": user_prompt})
                
                response = await client.post(
                    "http://127.0.0.1:11434/api/chat",
                    json={
                        "model": "gemma4:e4b",
                        "messages": messages,
                        "stream": False
                    }
                )
                
                if response.status_code == 200:
                    result = response.json()
                    report_content = result.get("message", {}).get("content", "")
                    
                    patient_id = f"PG-2026-{uuid.uuid4().hex[:6].upper()}"
                    save_patient_record(patient_id, name, age, pack_years, copd_score, report_content)

                    # Yield complete payload
                    payload = {
                        "status": "done",
                        "progress": 100,
                        "message": "Report generation completed!",
                        "copd_score": copd_score,
                        "triage_tier": triage_tier,
                        "triage_color": triage_color,
                        "report": report_content,
                        "patient_id": patient_id,
                        "done": True
                    }
                    yield f"data: {json.dumps(payload)}\n\n"
                    yield "data: [DONE]\n\n"
                else:
                    yield f"data: {json.dumps({'status': 'error', 'message': 'Ollama connection failed'})}\n\n"
        except Exception as e:
            print(f"Error in event_generator: {e}")
            if os.path.exists(temp_audio):
                os.remove(temp_audio)
            yield f"data: {json.dumps({'status': 'error', 'message': f'Internal triage failure: {str(e)}'})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")

class TranslationRequest(BaseModel):
    text: str
    target_language: str
    patient_id: Optional[str] = None

@app.post("/api/translate")
async def translate_endpoint(request: TranslationRequest):
    try:
        system_prompt = f"""You are a professional medical translator. 
Translate the provided clinical report completely into {request.target_language}.
Maintain all medical terminology, headers, bullet points, formatting, and severity markers exactly as written.
Do not write any introductory or concluding text. Only output the exact translation."""
        
        async with httpx.AsyncClient(timeout=None) as client:
            response = await client.post(
                "http://127.0.0.1:11434/api/chat",
                json={
                    "model": "gemma4:e4b",
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": request.text}
                    ],
                    "stream": False
                }
            )
            
            if response.status_code == 200:
                result = response.json()
                translated_text = result.get("message", {}).get("content", "")
                
                # Save translation inside local record if patient_id is provided
                if request.patient_id:
                    update_patient_translation(request.patient_id, request.target_language, translated_text)
                    
                return {"translated_text": translated_text}
            else:
                raise HTTPException(status_code=500, detail="Ollama translation failed")
    except Exception as e:
        print(f"Translation error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/records/{patient_id}")
async def delete_record(patient_id: str):
    records = load_patient_records()
    new_records = [r for r in records if r["id"] != patient_id]
    if len(new_records) == len(records):
        raise HTTPException(status_code=404, detail="Record not found")
    try:
        with open(RECORDS_FILE, 'w', encoding='utf-8') as f:
            json.dump(new_records, f, indent=2, ensure_ascii=False)
        return {"status": "success", "message": f"Record {patient_id} deleted."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/records")
async def get_records():
    return load_patient_records()

@app.get("/api/health")
async def health_check():
    return {"status": "ok", "memory_constraint": "16GB", "probe_loaded": os.path.exists(PROBE_PATH)}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
