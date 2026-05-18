import httpx
import json

async def call_ollama(model, system, user, images):
    """
    Actual implementation of Ollama call to the local instance.
    """
    url = "http://127.0.0.1:11434/api/chat"
    # Ensure we use the installed model we detected earlier
    model = "gemma4:e4b"
    
    # Strip any potential data URI headers from base64 images
    clean_images = []
    for img in images:
        clean_b64 = img.split(",")[1] if "," in img else img
        clean_images.append(clean_b64)

    messages = [
        {"role": "system", "content": system}
    ]
    
    # Place image BEFORE the text prompt to satisfy Gemma 4 multimodal best practices
    if clean_images:
        messages.append({
            "role": "user",
            "content": "Please analyze this attached chest X-ray:",
            "images": clean_images
        })

    # Then append the patient text context
    messages.append({
        "role": "user",
        "content": user
    })

    payload = {
        "model": model,
        "messages": messages,
        "stream": False,
        "format": "json",
        "options": {
            "temperature": 1.0,
            "top_p": 0.95
        }
    }
    
    async with httpx.AsyncClient(timeout=None) as client:
        try:
            response = await client.post(url, json=payload)
            response.raise_for_status()
            data = response.json()
            return data["message"]["content"]
        except Exception as e:
            print(f"Ollama Error: {e}")
            return '{"triage_decision": "System Error", "recommended_action": "Ensure Ollama is running.", "confidence_basis": "API unreachable.", "thinking_chain": "Failed to reach local Ollama.", "xray_features": []}'
