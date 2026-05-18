# PulmoGemma - Advanced Multi-Modal COPD Triage System

PulmoGemma is a state-of-the-art, offline-first, clinical decision support system designed to assist healthcare professionals in high-accuracy Chronic Obstructive Pulmonary Disease (COPD) screening and triage. 

Operating entirely offline, the system integrates advanced **acoustic deep learning**, **multimodal chest radiography vision**, and **Retrieval-Augmented Generation (RAG)** to compile complete clinical triage reports instantly on consumer-grade laptop architectures.

---

## Key Capabilities

*   **Acoustic COPD Triage (Google HeAR)**: Extracts sliding-window embeddings from patient breath or cough sound recordings using Google's **HeAR** foundation model. Embeddings are evaluated through a patient-isolated, calibrated classification probe to generate a robust Acoustic COPD Risk Index.
*   **Radiographic Visual Ingestion**: Analyzes uploaded chest X-rays or CT scans for critical visual benchmarks of hyperinflation (e.g., increased lung volume, flattened diaphragm, increased retrosternal clear space, and vascular tapering).
*   **Localized Guidelines RAG (ChromaDB)**: Embeds and retrieves localized clinical guidelines (such as WHO and GOLD guidelines) from a persistent **ChromaDB** vector store to ensure recommendation standard compliance.
*   **Local LLM Synthesis (Gemma 4 via Ollama)**: Synthesizes demographics, acoustic risk indices, radiographic insights, and retrieved guidelines using local Gemma 4 model instances to output clinical triage assessments.
*   **Multi-Language Localization**: Supports one-click translation and generation of patient-facing copies in Arabic, Spanish, French, and Urdu, while automatically maintaining a standardized English medical record.
*   **Privacy-Preserving & HIPAA-Compliant**: Requires no internet connection, no external API calls, and zero subscriptions, preserving patient data confidentiality.

---

## System Architecture

```mermaid
graph TD
    A[Patient Cough/Breath Recording] -->|Resampled 16kHz Mono| B[Google HeAR Encoder]
    B -->|Sliding-Window Embeddings| C[Calibrated COPD Linear Probe]
    C -->|Acoustic COPD Risk Index| G[Gemma 4 AI Orchestration]
    
    D[Optional Chest X-Ray/CT] -->|Base64 Multimodal Ingest| G
    
    E[GOLD/WHO PDF Guidelines] -->|Sentence-Transformers| F[ChromaDB RAG Store]
    F -->|Context Retrieval| G
    
    G -->|Local Inference via Ollama| H[Standardized English Clinical Report]
    H -->|Local Translation API| I[Multi-Language Patient PDF & Letterhead]
```

---

## Tech Stack

*   **Frontend**: Next.js 14 (App Router), TypeScript, TailwindCSS, Framer Motion (Kinetic Vector Grid background).
*   **Backend**: FastAPI, Uvicorn, HTTPX.
*   **Deep Learning Models**: Google HeAR (Pytorch), Sentence-Transformers (`all-MiniLM-L6-v2`), Scikit-Learn.
*   **Vector Database**: ChromaDB.
*   **Local Inference Engine**: Ollama (orchestrating `gemma4:e4b`).

---

## Hardware Requirements

*   **Operating System**: macOS (Apple Silicon M-series recommended) / Windows / Linux.
*   **RAM**: 16GB Minimum (Hard requirement for local LLM and HeAR models run in parallel).
*   **GPU Acceleration**: Supported via CoreML (macOS) / CUDA (Nvidia), but runs fully optimized on CPU.

---

## Quickstart Guide

### 1. Set Up Backend Dependencies

Create and activate a clean virtual environment, then install Python requirements:

```bash
# Navigate to the backend folder
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install required backend packages
pip install -r requirements.txt
```

### 2. Download Model Weights & Utilities

Download Google HeAR weights from Hugging Face Hub (gated repository; requires approval and an environment variable token):

```bash
export HF_TOKEN="your_huggingface_access_token"
python download_hear.py
```

### 3. Ingest Guidelines & Train COPD Probe

Prepare your localized medical guideline PDFs in `data/guidelines/` and place the raw ICBHI 2017 challenge dataset in `data/raw_icbhi/`. Run the offline data pipelines:

```bash
# Ingest clinical PDF guidelines into the ChromaDB RAG store
python setup_rag.py

# Preprocess the ICBHI dataset and slice into breath cycles
python process_icbhi.py

# Extract HeAR embeddings and train the calibrated probe
python train_probe.py
```

### 4. Start the Application Servers

Start the local FastAPI backend server:

```bash
# Make sure your virtual environment is active in the backend directory
uvicorn main:app --host 0.0.0.0 --port 8000
```

In a new terminal window, spin up the Next.js development server:

```bash
# Navigate to the frontend directory
cd frontend

# Install package dependencies
npm install

# Launch frontend development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser to access the dashboard.

---

## Clinical Parameters & Triage Risk Boundaries

The system classifies patients into three actionable triage categories based on their acoustic and radiographic data:

| Risk Category | Score Range | Actionable Patient Steps | Clinical Directives |
| :--- | :--- | :--- | :--- |
| **Green** | `< 40%` | General clinical baseline tracking. | Low likelihood of active exacerbation. |
| **Yellow** | `40% - 70%` | Pulmonologist consultation within 14 days. | Arrange standard spirometry (FEV1/FVC). |
| **Red** | `> 70%` | Urgent pulmonologist referral within 48-72 hours. | Immediate bronchodilator responsiveness testing. |

---

## License

This project is closed-source and intended solely for clinical research and healthcare decision support.
