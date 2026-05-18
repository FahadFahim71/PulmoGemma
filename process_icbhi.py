import os
import glob
import librosa
import soundfile as sf
import pandas as pd
from tqdm import tqdm

def process_icbhi():
    data_dir = 'data/raw_icbhi'
    output_dir = 'data/icbhi_processed'
    os.makedirs(output_dir, exist_ok=True)
    
    # 1. Parse the Diagnoses
    diag_file = os.path.join(data_dir, 'ICBHI_Challenge_diagnosis.txt')
    if not os.path.exists(diag_file):
        print(f"ERROR: Cannot find {diag_file}. Make sure you unzipped the dataset correctly.")
        return
        
    patient_diagnoses = {}
    with open(diag_file, 'r') as f:
        for line in f:
            parts = line.strip().split('\t')
            if len(parts) == 2:
                patient_diagnoses[parts[0]] = parts[1]

    location_map = {
        'Tc': 'Trachea', 'Al': 'Anterior Left', 'Ar': 'Anterior Right',
        'Pl': 'Posterior Left', 'Pr': 'Posterior Right',
        'Ll': 'Lateral Left', 'Lr': 'Lateral Right'
    }

    metadata = []
    wav_files = glob.glob(os.path.join(data_dir, '*.wav'))
    print(f"Found {len(wav_files)} total recordings. Filtering and slicing...")
    
    for wav_path in tqdm(wav_files):
        filename = os.path.basename(wav_path)
        base_name = filename.replace('.wav', '')
        txt_path = os.path.join(data_dir, f"{base_name}.txt")
        
        # Parse Filename Metadata
        parts = base_name.split('_')
        if len(parts) < 5:
            continue
            
        patient_id = parts[0]
        chest_loc_code = parts[2]
        equipment = parts[4]
        
        diagnosis = patient_diagnoses.get(patient_id, 'Unknown')
        
        # WE ONLY WANT COPD (1) AND HEALTHY (0)
        if diagnosis == 'COPD':
            label = 1
        elif diagnosis == 'Healthy':
            label = 0
        else:
            continue # Drops Asthma, URTI, Pneumonia
            
        if not os.path.exists(txt_path):
            continue
            
        # Load the 20-second audio file
        try:
            y, sr = librosa.load(wav_path, sr=16000, mono=True)
        except Exception as e:
            print(f"Error loading {filename}: {e}")
            continue
        
        # Read timestamps and slice into individual breaths
        with open(txt_path, 'r') as f:
            lines = f.readlines()
            
        for idx, line in enumerate(lines):
            time_parts = line.strip().split('\t')
            if len(time_parts) >= 2:
                start_time = float(time_parts[0])
                end_time = float(time_parts[1])
                
                start_sample = int(start_time * 16000)
                end_sample = int(end_time * 16000)
                
                cycle_audio = y[start_sample:end_sample]
                slice_filename = f"{base_name}_cycle_{idx}.wav"
                out_path = os.path.join(output_dir, slice_filename)
                
                # Save the sliced breath
                sf.write(out_path, cycle_audio, 16000)
                
                metadata.append({
                    'filename': slice_filename,
                    'patient_id': patient_id,
                    'label': label,
                    'chest_location': location_map.get(chest_loc_code, chest_loc_code),
                    'equipment': equipment,
                    'file_path': out_path
                })
                
    # Save the master CSV for the trainer
    if metadata:
        df = pd.DataFrame(metadata)
        df.to_csv('data/icbhi_metadata.csv', index=False)
        print(f"\nSUCCESS! Total audio slices extracted: {len(df)}")
        print(f"COPD Slices: {df['label'].sum()} | Healthy Slices: {len(df) - df['label'].sum()}")
    else:
        print("\nERROR: No data was extracted. Check your file paths.")

if __name__ == "__main__":
    process_icbhi()