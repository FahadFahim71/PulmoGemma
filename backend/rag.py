import os
import chromadb
from chromadb.utils import embedding_functions

# Use absolute path to ensure backend can find it
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROMA_DIR = os.path.join(BASE_DIR, 'chroma_store')
COLLECTION_NAME = 'copd_guidelines'
EMBEDDING_MODEL = '/Users/fahad/.cache/huggingface/hub/models--sentence-transformers--all-MiniLM-L6-v2/snapshots/c9745ed1d9f207416be6d2e6f8de32d1f16199bf'

def query_copd_guidelines(query_text: str, n_results: int = 3) -> str:
    """
    Queries the persistent ChromaDB store for COPD guidelines.
    Returns a concatenated string of the top relevant chunks.
    """
    if not os.path.exists(CHROMA_DIR):
        return "Guideline store not initialized."

    client = chromadb.PersistentClient(path=CHROMA_DIR)
    
    ef = embedding_functions.SentenceTransformerEmbeddingFunction(
        model_name=EMBEDDING_MODEL
    )
    
    try:
        collection = client.get_collection(
            name=COLLECTION_NAME,
            embedding_function=ef
        )
        
        results = collection.query(
            query_texts=[query_text],
            n_results=n_results
        )
        
        if not results or not results['documents'] or not results['documents'][0]:
            return "No relevant guidelines found."
            
        # Concatenate retrieved chunks
        chunks = results['documents'][0]
        print(f"  [RAG] Retrieved {len(chunks)} relevant chunks from {COLLECTION_NAME}")
        context = "\n---\n".join(chunks)
        return context
        
    except Exception as e:
        print(f"RAG Error: {e}")
        return f"Error retrieving guidelines: {str(e)}"

if __name__ == "__main__":
    # Test query
    test_context = query_copd_guidelines("diagnostic benchmarks for COPD")
    print(f"Test Context:\n{test_context}")
