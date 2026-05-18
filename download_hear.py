"""
download_hear.py
----------------
Downloads the Google HeAR model weights from Hugging Face Hub
to models/hear/ using huggingface_hub.
"""

import os
from huggingface_hub import snapshot_download

MODEL_REPO = 'google/hear-pytorch'
LOCAL_DIR = 'models/hear'

def main():
    os.makedirs(LOCAL_DIR, exist_ok=True)
    
    token = os.environ.get('HF_TOKEN', None)
    
    print(f"Downloading {MODEL_REPO} to {LOCAL_DIR}...")
    if token:
        print("  Using HF_TOKEN from environment.")
    else:
        print("  No HF_TOKEN set. Will try default credentials.")
    
    try:
        snapshot_download(
            repo_id=MODEL_REPO,
            local_dir=LOCAL_DIR,
            token=token,
        )
        print(f"HeAR model downloaded successfully to {LOCAL_DIR}")
        # List downloaded files
        for root, dirs, files in os.walk(LOCAL_DIR):
            for f in files:
                fpath = os.path.join(root, f)
                size_mb = os.path.getsize(fpath) / (1024 * 1024)
                print(f"  {fpath} ({size_mb:.1f} MB)")
    except Exception as e:
        print(f"ERROR downloading HeAR model: {e}")
        print("You may need to authenticate with `huggingface-cli login`")
        print("and/or request access at https://huggingface.co/google/hear-pytorch")
        raise

if __name__ == '__main__':
    main()
