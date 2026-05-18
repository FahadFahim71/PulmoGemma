import os
import glob
import chromadb
from chromadb.utils import embedding_functions
from langchain_text_splitters import RecursiveCharacterTextSplitter

GUIDELINES_DIR = 'data/guidelines'
CHROMA_DIR = './chroma_store'
COLLECTION_NAME = 'copd_guidelines'
EMBEDDING_MODEL = '/Users/fahad/.cache/huggingface/hub/models--sentence-transformers--all-MiniLM-L6-v2/snapshots/c9745ed1d9f207416be6d2e6f8de32d1f16199bf'
CHUNK_SIZE = 1000
CHUNK_OVERLAP = 150

def setup_rag():
    """Main RAG setup: ingest Markdown/Text into ChromaDB."""
    os.makedirs(CHROMA_DIR, exist_ok=True)
    
    # Initialize ChromaDB with persistent storage
    client = chromadb.PersistentClient(path=CHROMA_DIR)
    
    # Use sentence-transformers for embeddings
    ef = embedding_functions.SentenceTransformerEmbeddingFunction(
        model_name=EMBEDDING_MODEL
    )
    
    # Clear existing collection if it exists to ensure a completely fresh rebuild
    try:
        client.delete_collection(name=COLLECTION_NAME)
        print(f"Cleared existing collection '{COLLECTION_NAME}' for fresh rebuild.")
    except Exception:
        pass

    # Create or get collection
    collection = client.get_or_create_collection(
        name=COLLECTION_NAME,
        embedding_function=ef,
        metadata={"description": "Medical guidelines for COPD triage"}
    )
    
    # Find all MD, TXT, and PDF files in the guidelines directory
    files = (glob.glob(os.path.join(GUIDELINES_DIR, '*.md')) + 
             glob.glob(os.path.join(GUIDELINES_DIR, '*.txt')) +
             glob.glob(os.path.join(GUIDELINES_DIR, '*.pdf')))
    
    if not files:
        print(f"No guideline files found in {GUIDELINES_DIR}/")
        # Create a dummy guideline if empty just to have something
        dummy_file = os.path.join(GUIDELINES_DIR, 'copd_basics.md')
        with open(dummy_file, 'w') as f:
            f.write("# COPD Clinical Basics\nCOPD is characterized by persistent respiratory symptoms and airflow limitation. Risk factors include smoking (measured in pack-years) and age. Diagnostic benchmarks include hyperinflation and flattened diaphragm on chest X-rays.")
        files = [dummy_file]
    
    print(f"Found {len(files)} guideline files to ingest:")
    
    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size=CHUNK_SIZE,
        chunk_overlap=CHUNK_OVERLAP,
        separators=["\n\n", "\n", ". ", " ", ""]
    )
    
    all_chunks = []
    all_ids = []
    all_metadata = []
    
    for file_path in files:
        filename = os.path.basename(file_path)
        print(f"  Processing: {filename}")
        
        if file_path.lower().endswith('.pdf'):
            try:
                import fitz
                doc = fitz.open(file_path)
                text = ""
                for page_num, page in enumerate(doc):
                    text += f"\n--- Page {page_num + 1} ---\n"
                    text += page.get_text()
            except Exception as e:
                print(f"    Error reading PDF {filename}: {e}")
                continue
        else:
            with open(file_path, 'r', encoding='utf-8') as f:
                text = f.read()
        
        chunks = text_splitter.split_text(text)
        print(f"    Extracted {len(chunks)} chunks")
        
        for i, chunk in enumerate(chunks):
            chunk_id = f"{filename}__chunk_{i:04d}"
            all_chunks.append(chunk)
            all_ids.append(chunk_id)
            all_metadata.append({
                "source": filename,
                "chunk_index": i
            })
    
    if all_chunks:
        # Add in batches
        batch_size = 100
        for i in range(0, len(all_chunks), batch_size):
            batch_end = min(i + batch_size, len(all_chunks))
            collection.add(
                documents=all_chunks[i:batch_end],
                ids=all_ids[i:batch_end],
                metadatas=all_metadata[i:batch_end]
            )
        
        print(f"\nIngested {len(all_chunks)} chunks into ChromaDB")
        print(f"Collection '{COLLECTION_NAME}' now has {collection.count()} documents")
    
    print(f"\nChromaDB store saved to: {os.path.abspath(CHROMA_DIR)}")

if __name__ == '__main__':
    setup_rag()
