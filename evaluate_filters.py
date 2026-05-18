import os
import sys
import pickle
import warnings
import torch
import librosa
import numpy as np
import pandas as pd
from tqdm import tqdm
from transformers import AutoModel

# Optimize for CPU
torch.set_num_threads(os.cpu_count())
warnings.filterwarnings('ignore')

# ── CONFIGURATION ─────────────────────────────────────────────────
RAW_DATA_DIR = 'data/raw_icbhi'
DIAGNOSIS_PATH = os.path.join(RAW_DATA_DIR, 'ICBHI_Challenge_diagnosis.txt')
TRAIN_TEST_SPLIT_PATH = 'data/ICBHI_challenge_train_test.txt'
PROBE_PATH = 'models/copd_probe.pkl'

TARGET_SR = 16000
CLIP_LENGTH = 32000
HOP_LENGTH = 16000

# ── LOAD HEAR UTILITIES ───────────────────────────────────────────
sys.path.append(os.path.abspath('hear'))
try:
    import importlib
    audio_utils = importlib.import_module("hear.python.data_processing.audio_utils")
    preprocess_audio_fn = audio_utils.preprocess_audio
except ImportError:
    print("ERROR: Could not load Google HeAR utilities. Ensure 'hear' folder exists.")
    exit(1)

def extract_embedding_hear(chunk, model):
    input_tensor = np.expand_dims(chunk, axis=0)
    with torch.no_grad():
        preprocessed_tensor = preprocess_audio_fn(torch.Tensor(input_tensor))
        outputs = model(preprocessed_tensor)
        if hasattr(outputs, "pooler_output") and outputs.pooler_output is not None:
            emb = outputs.pooler_output
        else:
            emb = outputs[0].mean(dim=1)
        return emb[0].cpu().numpy()

def main():
    if not os.path.exists(PROBE_PATH):
        print(f"ERROR: Probe not found at {PROBE_PATH}.")
        return

    print("Parsing Diagnoses and Official Test Split...")
    
    # 1. Load Diagnoses
    diagnoses = {}
    with open(DIAGNOSIS_PATH, 'r') as f:
        for line in f:
            parts = line.strip().split('\t')
            if len(parts) == 2:
                diagnoses[parts[0]] = parts[1]

    # 2. Load Train/Test Split
    test_recordings = set()
    with open(TRAIN_TEST_SPLIT_PATH, 'r') as f:
        for line in f:
            parts = line.strip().split('\t')
            if len(parts) == 2 and parts[1].strip() == 'test':
                test_recordings.add(parts[0].strip())

    print("Loading Google HeAR Model and Scaled Probe...")
    hf_token = os.environ.get("HF_TOKEN", None)
    hear_model = AutoModel.from_pretrained("google/hear-pytorch", token=hf_token)
    hear_model.eval()
    
    with open(PROBE_PATH, 'rb') as f:
        probe = pickle.load(f)

    results = []
    
    # Get all raw test files (filtering for only COPD and Healthy)
    raw_files = [f for f in os.listdir(RAW_DATA_DIR) if f.endswith('.wav')]
    test_files = [f for f in raw_files if f.replace('.wav', '') in test_recordings]
    
    print(f"\nEvaluating {len(test_files)} full 20-second RAW recordings from the Test Set...")
    
    for filename in tqdm(test_files):
        patient_id = filename.split('_')[0]
        actual_dx = diagnoses.get(patient_id, 'Unknown')
        
        # We only trained on COPD and Healthy, skip Asthma/URTI/etc for this test
        if actual_dx not in ['COPD', 'Healthy']:
            continue
            
        file_path = os.path.join(RAW_DATA_DIR, filename)
        
        try:
            y, sr = librosa.load(file_path, sr=TARGET_SR, mono=True)
            
            probs = []
            # Slide across the full 20-second messy recording
            for start in range(0, max(1, len(y) - CLIP_LENGTH + HOP_LENGTH), HOP_LENGTH):
                end = start + CLIP_LENGTH
                chunk = y[start:end]
                
                if len(chunk) < CLIP_LENGTH:
                    chunk = np.pad(chunk, (0, CLIP_LENGTH - len(chunk)))
                    
                emb = extract_embedding_hear(chunk, hear_model)
                prob = float(probe.predict_proba(emb.reshape(1, -1))[0][1])
                probs.append(prob)
            
            if not probs:
                continue
                
            # Calculate the different aggregation metrics
            score_max = np.max(probs)
            score_85 = np.percentile(probs, 85)
            score_80 = np.percentile(probs, 80)
            score_median = np.median(probs)
            score_mean = np.mean(probs)
            
            results.append({
                "Patient": patient_id,
                "File": filename[:20] + "...",
                "Actual": actual_dx,
                "Chunks": len(probs),
                "Max": score_max,
                "p85": score_85,
                "p80": score_80,
                "Median": score_median,
                "Mean": score_mean,
            })
            
        except Exception as e:
            print(f"Error processing {filename}: {e}")

    # Sort results to group Healthy and COPD together for easy comparison
    results.sort(key=lambda x: x['Actual'])

    print("\n\n" + "="*105)
    print(f"{'FILE':<23} | {'ACTUAL':<8} | {'CHUNKS'} | {'MAX (Spikes)':<12} | {'85th %':<8} | {'80th %':<8} | {'MEDIAN':<8} | {'MEAN':<8}")
    print("="*105)
    
    for r in results:
        # Highlight Healthy false-positives at the MAX level to show why max() fails
        max_flag = "⚠️" if r['Actual'] == 'Healthy' and r['Max'] > 0.50 else "  "
        
        print(f"{r['File']:<23} | {r['Actual']:<8} | {r['Chunks']:<6} | {r['Max']:<5.4f} {max_flag}   | {r['p85']:<8.4f} | {r['p80']:<8.4f} | {r['Median']:<8.4f} | {r['Mean']:<8.4f}")
        
    print("="*105)

if __name__ == '__main__':
    main()