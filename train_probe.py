import os
import sys
import gc
import pickle
import warnings
import torch
import librosa
import numpy as np
import pandas as pd
from tqdm import tqdm
from transformers import AutoModel
from sklearn.linear_model import LogisticRegression
from sklearn.calibration import CalibratedClassifierCV
from sklearn.metrics import roc_auc_score, classification_report
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

# Optimize for CPU-only laptop architectures
torch.set_num_threads(os.cpu_count())
warnings.filterwarnings('ignore')

# ── CONFIGURATION ─────────────────────────────────────────────────
METADATA_PATH = 'data/icbhi_metadata.csv'
TRAIN_TEST_SPLIT_PATH = 'data/ICBHI_challenge_train_test.txt'
MODEL_DIR = 'models'
PROBE_PATH = os.path.join(MODEL_DIR, 'copd_probe.pkl')
TARGET_SR = 16000
CLIP_LENGTH = 32000  # Google HeAR requires exactly 2 seconds of audio (16000 * 2)
HOP_LENGTH = 16000   # 1 second stride for sliding window extraction

# ── CLONE GOOGLE HEALTH REPO FOR UTILITIES ────────────────────────
if not os.path.exists('hear'):
    print("Cloning official Google Health HeAR repository for tokenization utilities...")
    os.system("git clone https://github.com/google-health/hear.git")

# Dynamically inject the repository folder into system environment paths
sys.path.append(os.path.abspath('hear'))
import importlib
try:
    audio_utils = importlib.import_module("hear.python.data_processing.audio_utils")
    preprocess_audio_fn = audio_utils.preprocess_audio
except ImportError:
    print("ERROR: Failed to import Google HeAR processing modules.")
    print("Ensure git is installed and can reach github.com/google-health/hear.git")
    exit(1)


def load_hear_model():
    print("Initializing Google HeAR Model via Hugging Face...")
    try:
        model_name = "google/hear-pytorch"
        hf_token = os.environ.get("HF_TOKEN", None)
        
        if not hf_token:
            print("\n⚠️ WARNING: HF_TOKEN environment variable is missing!")
            print("Run: export HF_TOKEN='your_token' in your terminal environment first.\n")
            
        model = AutoModel.from_pretrained(model_name, token=hf_token)
        model.eval()
        return model
    except Exception as e:
        print(f"Failed to load gated model architecture: {e}")
        exit(1)


def extract_embedding_hear(chunk, model):
    """Expects an exact 32,000 length chunk, padding logic is handled in the main loop."""
    input_tensor = np.expand_dims(chunk, axis=0)
    
    with torch.no_grad():
        # Execute official mel-spectrogram transformation matrix patches
        preprocessed_tensor = preprocess_audio_fn(torch.Tensor(input_tensor))
        outputs = model(preprocessed_tensor)
        
        if hasattr(outputs, "pooler_output") and outputs.pooler_output is not None:
            emb = outputs.pooler_output
        else:
            emb = outputs[0].mean(dim=1)
            
        return emb[0].cpu().numpy()


def main():
    os.makedirs(MODEL_DIR, exist_ok=True)
    
    if not os.path.exists(METADATA_PATH) or not os.path.exists(TRAIN_TEST_SPLIT_PATH):
        print("ERROR: Required data files are missing from the project directory.")
        return

    print("Parsing official competition split assignments...")
    train_test_map = {}
    with open(TRAIN_TEST_SPLIT_PATH, 'r') as f:
        for line in f:
            parts = line.strip().split('\t')
            if len(parts) == 2:
                train_test_map[parts[0]] = parts[1].strip()

    print("Loading dataset metadata...")
    df = pd.read_csv(METADATA_PATH)
    
    hear_model = load_hear_model()
    
    X_train_list, y_train_list = [], []
    X_test_list, y_test_list = [], []
    
    print(f"\nExtracting sliding-window embeddings for {len(df)} breath cycles...")
    for idx, row in tqdm(df.iterrows(), total=len(df)):
        try:
            # Parse the baseline recording identity to inspect split boundaries
            base_recording_id = row['filename'].split('_cycle_')[0]
            split_assignment = train_test_map.get(base_recording_id, 'train')
            
            y, sr = librosa.load(row['file_path'], sr=TARGET_SR, mono=True)
            
            # SLIDING WINDOW TRAINING EXTRACTION
            for start in range(0, max(1, len(y) - CLIP_LENGTH + HOP_LENGTH), HOP_LENGTH):
                end = start + CLIP_LENGTH
                chunk = y[start:end]
                
                # Pad the final chunk if it's shorter than 2 seconds
                if len(chunk) < CLIP_LENGTH:
                    chunk = np.pad(chunk, (0, CLIP_LENGTH - len(chunk)))
                    
                emb = extract_embedding_hear(chunk, hear_model)
                
                # Append the embedding to the correct split
                if split_assignment == 'train':
                    X_train_list.append(emb)
                    y_train_list.append(row['label'])
                else:
                    X_test_list.append(emb)
                    y_test_list.append(row['label'])
        except Exception:
            pass
            
    print("\nExtraction finished. Releasing Google HeAR from memory...")
    del hear_model
    gc.collect()
    
    X_train = np.array(X_train_list)
    y_train = np.array(y_train_list)
    X_test = np.array(X_test_list)
    y_test = np.array(y_test_list)
    
    print(f"\nDataset Statistics:")
    print(f"├── Train Set size: {len(X_train)} chunks (COPD: {np.sum(y_train)}, Healthy: {len(y_train) - np.sum(y_train)})")
    print(f"└── Test Set size:  {len(X_test)} chunks (COPD: {np.sum(y_test)}, Healthy: {len(y_test) - np.sum(y_test)})")
    
    print("\nTraining Calibrated Probe for COPD Triage...")
    
    # Standardized pipeline: feature scaling followed by Logistic Regression
    base_clf = make_pipeline(
        StandardScaler(),
        LogisticRegression(class_weight='balanced', max_iter=2000, random_state=42)
    )
    calibrated_clf = CalibratedClassifierCV(estimator=base_clf, method='isotonic', cv=5)
    calibrated_clf.fit(X_train, y_train)
    
    # Evaluate across test set
    y_prob = calibrated_clf.predict_proba(X_test)[:, 1]
    y_pred = calibrated_clf.predict(X_test)
    
    auroc = roc_auc_score(y_test, y_prob)
    print(f"\n=====================================")
    print(f"       EVALUATION PERFORMANCE        ")
    print(f"=====================================")
    print(f"Validated AUROC Score: {auroc:.4f}")
    print("\nClassification Report:")
    print(classification_report(y_test, y_pred, target_names=['Healthy', 'COPD']))
    
    with open(PROBE_PATH, 'wb') as f:
        pickle.dump(calibrated_clf, f)
    print(f"\nSUCCESS! COPD Probe saved to {PROBE_PATH}")


if __name__ == '__main__':
    main()