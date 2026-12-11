"""Optional LLM layer (Groq / Gemini / local Ollama). Only ever sees graph facts."""
from __future__ import annotations

import json
import os
from typing import AsyncIterator, Optional

import httpx

SYSTEM_PROMPT = (
    "You are CodeAtlas Copilot, an assistant that explains a software system to engineers. "
    "You are given FACTS extracted from a static code graph (with [file:line] citations) and code SNIPPETS. "
    "Answer ONLY from the facts and snippets. Cite every claim with the exact [file:line] tags as given; never "
    "invent file names, line numbers, functions or tables. If the facts do not contain the answer, say so. "
    "Use concise GitHub-flavoured markdown: a short heading, bullets, bold for key numbers. Keep it under 250 words."
)


def provider() -> Optional[str]:
    if os.environ.get("GROQ_API_KEY"):
        return "groq"
    if os.environ.get("GEMINI_API_KEY"):
        return "gemini"
    if os.environ.get("OLLAMA_URL"):
        return "ollama"
    return None


def build_user_prompt(question: str, facts_md: str, snippets: list[dict]) -> str:
    parts = [f"QUESTION:\n{question}\n", "FACTS (from the code graph):\n" + facts_md]
    for s in snippets:
        parts.append(f"SNIPPET {s['file']} lines {s['start']}-{s['end']}:\n{s['code']}")
    return "\n\n".join(parts)


async def stream_completion(question: str, facts_md: str, snippets: list[dict]) -> AsyncIterator[str]:
    p = provider()
    if p is None:
        return
    user = build_user_prompt(question, facts_md, snippets)
    timeout = httpx.Timeout(60.0, connect=10.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        if p == "groq":
            body = {
                "model": os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile"),
                "messages": [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}],
                "temperature": 0.1,
                "stream": True,
            }
            headers = {"Authorization": f"Bearer {os.environ['GROQ_API_KEY']}"}
            async with client.stream("POST", "https://api.groq.com/openai/v1/chat/completions",
                                     json=body, headers=headers) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        break
                    try:
                        delta = json.loads(data)["choices"][0]["delta"].get("content")
                    except (KeyError, IndexError, json.JSONDecodeError):
                        continue
                    if delta:
                        yield delta
        elif p == "gemini":
            model = os.environ.get("GEMINI_MODEL", "gemini-2.0-flash")
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse"
            body = {
                "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
                "contents": [{"role": "user", "parts": [{"text": user}]}],
                "generationConfig": {"temperature": 0.1},
            }
            async with client.stream("POST", url, json=body,
                                     headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]}) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    try:
                        parts = json.loads(line[5:])["candidates"][0]["content"]["parts"]
                    except (KeyError, IndexError, json.JSONDecodeError):
                        continue
                    for part in parts:
                        if part.get("text"):
                            yield part["text"]
        elif p == "ollama":
            base = os.environ["OLLAMA_URL"].rstrip("/")
            body = {
                "model": os.environ.get("OLLAMA_MODEL", "llama3.1"),
                "messages": [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}],
                "stream": True,
                "options": {"temperature": 0.1},
            }
            async with client.stream("POST", f"{base}/api/chat", json=body) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line.strip():
                        continue
                    try:
                        msg = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    text = (msg.get("message") or {}).get("content")
                    if text:
                        yield text
                    if msg.get("done"):
                        break
