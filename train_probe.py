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
from sklearn.model_selection import GroupKFold
from sklearn.metrics import roc_auc_score, classification_report
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

torch.set_num_threads(os.cpu_count())
warnings.filterwarnings('ignore')

METADATA_PATH = 'data/icbhi_metadata.csv'
TRAIN_TEST_SPLIT_PATH = 'data/ICBHI_challenge_train_test.txt'
MODEL_DIR = 'models'
PROBE_PATH = os.path.join(MODEL_DIR, 'copd_probe.pkl')
TARGET_SR = 16000
CLIP_LENGTH = 32000  # 2 seconds at 16kHz
HOP_LENGTH = 16000   # 1 second stride

if not os.path.exists('hear'):
    print("Cloning official Google Health HeAR repository for tokenization utilities...")
    os.system("git clone https://github.com/google-health/hear.git")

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
        hf_token = os.environ.get("HF_TOKEN")
        if not hf_token:
            print("\nWARNING: HF_TOKEN environment variable is missing!")
            print("Run: export HF_TOKEN='your_token' in your terminal environment first.\n")
        model = AutoModel.from_pretrained("google/hear-pytorch", token=hf_token)
        model.eval()
        return model
    except Exception as e:
        print(f"Failed to load HeAR model: {e}")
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

    X_train_list, y_train_list, groups_train = [], [], []
    X_test_list,  y_test_list,  groups_test  = [], [], []
    skipped = 0

    print(f"\nExtracting sliding-window embeddings for {len(df)} breath cycles...")
    for idx, row in tqdm(df.iterrows(), total=len(df)):
        try:
            base_recording_id = row['filename'].split('_cycle_')[0]
            split_assignment = train_test_map.get(base_recording_id, 'train')
            # Patient ID is the leading numeric prefix (e.g. '102' from '102_1b1_Ar...')
            patient_id = row['filename'].split('_')[0]

            y, sr = librosa.load(row['file_path'], sr=TARGET_SR, mono=True)

            for start in range(0, max(1, len(y) - CLIP_LENGTH + HOP_LENGTH), HOP_LENGTH):
                end = start + CLIP_LENGTH
                chunk = y[start:end]
                if len(chunk) < CLIP_LENGTH:
                    chunk = np.pad(chunk, (0, CLIP_LENGTH - len(chunk)))

                emb = extract_embedding_hear(chunk, hear_model)

                if split_assignment == 'train':
                    X_train_list.append(emb)
                    y_train_list.append(row['label'])
                    groups_train.append(patient_id)
                else:
                    X_test_list.append(emb)
                    y_test_list.append(row['label'])
                    groups_test.append(patient_id)

        except Exception as e:
            skipped += 1
            print(f"  Skipping {row.get('filename', idx)}: {e}")

    if skipped:
        print(f"\nWARNING: Skipped {skipped} cycles due to errors (see above).")

    print("\nExtraction finished. Releasing Google HeAR from memory...")
    del hear_model
    gc.collect()

    X_train = np.array(X_train_list)
    y_train = np.array(y_train_list)
    X_test  = np.array(X_test_list)
    y_test  = np.array(y_test_list)
    groups_train = np.array(groups_train)

    print(f"\nDataset Statistics:")
    print(f"├── Train: {len(X_train)} chunks, {len(set(groups_train))} patients "
          f"(COPD: {np.sum(y_train)}, Healthy: {len(y_train) - np.sum(y_train)})")
    print(f"└── Test:  {len(X_test)} chunks, {len(set(groups_test))} patients "
          f"(COPD: {np.sum(y_test)}, Healthy: {len(y_test) - np.sum(y_test)})")

    # Confirm zero patient overlap between splits
    overlap = set(groups_train) & set(groups_test)
    if overlap:
        print(f"\nWARNING: {len(overlap)} patient(s) appear in both train and test: {overlap}")
    else:
        print(f"\nPatient split integrity: OK — no overlap between train and test.")

    print("\nTraining Calibrated Probe for COPD Triage...")
    base_clf = make_pipeline(
        StandardScaler(),
        LogisticRegression(class_weight='balanced', max_iter=2000, random_state=42)
    )
    # GroupKFold ensures no patient's chunks span both fit and calibration folds.
    gkf = GroupKFold(n_splits=5)
    calibrated_clf = CalibratedClassifierCV(estimator=base_clf, method='isotonic', cv=gkf)
    calibrated_clf.fit(X_train, y_train, groups=groups_train)

    # ── Chunk-level evaluation (inflated; shown for reference only) ──
    y_prob_chunks = calibrated_clf.predict_proba(X_test)[:, 1]
    y_pred_chunks = calibrated_clf.predict(X_test)
    chunk_auroc = roc_auc_score(y_test, y_prob_chunks)

    # ── Patient-level evaluation (the real decision unit) ──
    patient_probs = {}
    patient_labels = {}
    for prob, label, pid in zip(y_prob_chunks, y_test, groups_test):
        patient_probs.setdefault(pid, []).append(prob)
        patient_labels[pid] = label  # label is constant per patient

    pids_ordered = list(patient_probs.keys())
    agg_probs  = np.array([np.median(patient_probs[p]) for p in pids_ordered])
    agg_labels = np.array([patient_labels[p]           for p in pids_ordered])
    patient_auroc = roc_auc_score(agg_labels, agg_probs)
    n_patients = len(pids_ordered)

    print(f"\n{'='*45}")
    print(f"       EVALUATION PERFORMANCE")
    print(f"{'='*45}")
    print(f"Chunk-level AUROC  (inflated, {len(X_test)} chunks): {chunk_auroc:.4f}")
    print(f"Patient-level AUROC (n={n_patients} patients):       {patient_auroc:.4f}")
    print(f"\nClassification Report (chunk-level, for reference):")
    print(classification_report(y_test, y_pred_chunks, target_names=['Healthy', 'COPD']))
    print(f"NOTE: Patient-level AUROC is the meaningful metric. Chunk-level is")
    print(f"      inflated because correlated chunks from the same patient inflate AUC.")

    with open(PROBE_PATH, 'wb') as f:
        pickle.dump(calibrated_clf, f)
    print(f"\nSUCCESS! COPD Probe saved to {PROBE_PATH}")
    print(f"Report these numbers: Patient-level AUROC = {patient_auroc:.4f} (n={n_patients})")


if __name__ == '__main__':
    main()
