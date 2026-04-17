import asyncio
import base64
import json
import os
import re
import xml.etree.ElementTree as ET
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from groq import AsyncGroq

load_dotenv()

app = FastAPI(title="AI Developments API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
HF_API_KEY = os.getenv("HF_API_KEY")
GITHUB_TOKEN = os.getenv("GITHUB_TOKEN")

groq_client = AsyncGroq(api_key=GROQ_API_KEY)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _arxiv_phrase(domain: str) -> str:
    """Wrap multi-word domain in quotes for arXiv phrase matching."""
    words = domain.strip().split()
    return f'"{domain}"' if len(words) > 1 else domain


# ---------------------------------------------------------------------------
# Data fetchers — general (no domain)
# ---------------------------------------------------------------------------

async def fetch_arxiv_papers() -> List[Dict[str, Any]]:
    """Fetch the most recently submitted AI/ML papers from arXiv."""
    params = {
        "search_query": "cat:cs.AI OR cat:cs.LG OR cat:cs.CL OR cat:cs.CV",
        "sortBy": "submittedDate",
        "sortOrder": "descending",
        "max_results": 8,
    }
    return await _query_arxiv(params)


async def fetch_huggingface_papers() -> List[Dict[str, Any]]:
    """Fetch HuggingFace's daily curated AI paper highlights."""
    url = "https://huggingface.co/api/daily_papers"
    headers: Dict[str, str] = {}
    if HF_API_KEY:
        headers["Authorization"] = f"Bearer {HF_API_KEY}"

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(url, headers=headers)
        response.raise_for_status()

    data = response.json()
    papers: List[Dict[str, Any]] = []

    for item in data[:8]:
        paper = item.get("paper", {})
        title = (paper.get("title") or "").strip()
        summary = (paper.get("summary") or "").strip()
        paper_id = (paper.get("id") or "").strip()

        if not title or not paper_id:
            continue

        papers.append({
            "title": title,
            "description": summary[:700] if summary else "No abstract available.",
            "url": f"https://huggingface.co/papers/{paper_id}",
            "source": "Hugging Face",
        })

    return papers


async def fetch_github_repos() -> List[Dict[str, Any]]:
    """Fetch recently active AI/LLM repositories from GitHub."""
    params = {
        "q": 'llm OR "large language model" OR "generative ai" stars:>100 pushed:>2026-01-01',
        "sort": "updated",
        "order": "desc",
        "per_page": 8,
    }
    return await _query_github(params)


# ---------------------------------------------------------------------------
# Data fetchers — domain-specific
# ---------------------------------------------------------------------------

async def fetch_arxiv_by_domain(domain: str) -> List[Dict[str, Any]]:
    """Search arXiv papers within AI categories for a specific domain."""
    phrase = _arxiv_phrase(domain)
    params = {
        "search_query": (
            f"(cat:cs.AI OR cat:cs.LG OR cat:cs.CL OR cat:cs.CV) "
            f"AND all:{phrase}"
        ),
        "sortBy": "submittedDate",
        "sortOrder": "descending",
        "max_results": 8,
    }
    return await _query_arxiv(params)


async def fetch_huggingface_models_by_domain(domain: str) -> List[Dict[str, Any]]:
    """Search recently updated HuggingFace models for a specific domain.

    HuggingFace's search API rejects queries longer than ~2 words, so we
    limit the search term to the two most significant words of the domain.
    """
    # Use at most 2 words — HF returns 400 for longer phrases
    search_term = " ".join(domain.strip().split()[:2])

    url = "https://huggingface.co/api/models"
    headers: Dict[str, str] = {}
    if HF_API_KEY:
        headers["Authorization"] = f"Bearer {HF_API_KEY}"

    params = {
        "search": search_term,
        "sort": "lastModified",  # most recently updated models first
        "limit": 8,
        "full": "true",
    }

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(url, headers=headers, params=params)
        # 400 means the query was rejected — return empty rather than crashing
        if response.status_code == 400:
            return []
        response.raise_for_status()

    data = response.json()
    models: List[Dict[str, Any]] = []

    for model in data:
        model_id = (model.get("id") or model.get("modelId") or "").strip()
        if not model_id:
            continue

        pipeline = (model.get("pipeline_tag") or "").replace("-", " ")
        tags = [
            t for t in model.get("tags", [])
            if ":" not in t and len(t) < 35
        ][:5]

        parts: List[str] = []
        if pipeline:
            parts.append(f"Task type: {pipeline}")
        if tags:
            parts.append(f"Tags: {', '.join(tags)}")

        description = ". ".join(parts) if parts else "A trending AI model on Hugging Face."

        models.append({
            "title": model_id,
            "description": description,
            "url": f"https://huggingface.co/{model_id}",
            "source": "Hugging Face",
        })

    return models


async def fetch_github_repos_by_domain(domain: str) -> List[Dict[str, Any]]:
    """Search GitHub repos relevant to a specific AI domain."""
    params = {
        "q": f'"{domain}" stars:>20 pushed:>2026-01-01',
        "sort": "updated",
        "order": "desc",
        "per_page": 8,
    }
    return await _query_github(params)


# ---------------------------------------------------------------------------
# Shared low-level fetchers
# ---------------------------------------------------------------------------

async def _query_arxiv(params: Dict[str, Any]) -> List[Dict[str, Any]]:
    url = "https://export.arxiv.org/api/query"
    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(url, params=params)
        response.raise_for_status()

    root = ET.fromstring(response.text)
    ns = {"atom": "http://www.w3.org/2005/Atom"}
    papers: List[Dict[str, Any]] = []

    for entry in root.findall("atom:entry", ns):
        title_el = entry.find("atom:title", ns)
        summary_el = entry.find("atom:summary", ns)
        id_el = entry.find("atom:id", ns)
        if not all([title_el is not None, summary_el is not None, id_el is not None]):
            continue

        title = re.sub(r"\s+", " ", title_el.text or "").strip()
        summary = re.sub(r"\s+", " ", summary_el.text or "").strip()
        link = (id_el.text or "").strip()

        if title and link:
            papers.append({
                "title": title,
                "description": summary[:700],
                "url": link,
                "source": "arXiv",
            })

    return papers


async def _query_github(params: Dict[str, Any]) -> List[Dict[str, Any]]:
    url = "https://api.github.com/search/repositories"
    headers: Dict[str, str] = {"Accept": "application/vnd.github.v3+json"}
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(url, headers=headers, params=params)
        response.raise_for_status()

    data = response.json()
    repos: List[Dict[str, Any]] = []

    for repo in data.get("items", []):
        desc = (repo.get("description") or "No description provided.").strip()
        repos.append({
            "title": repo["full_name"],
            "description": desc[:700],
            "url": repo["html_url"],
            "source": "GitHub",
        })

    return repos


# ---------------------------------------------------------------------------
# Deduplication
# ---------------------------------------------------------------------------

def deduplicate(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Remove near-duplicate entries based on title similarity (>75% match)."""
    unique: List[Dict[str, Any]] = []
    for item in items:
        is_dup = any(
            SequenceMatcher(
                None, item["title"].lower(), existing["title"].lower()
            ).ratio() > 0.75
            for existing in unique
        )
        if not is_dup:
            unique.append(item)
    return unique


# ---------------------------------------------------------------------------
# LLM enrichment
# ---------------------------------------------------------------------------

_sem = asyncio.Semaphore(5)


async def enrich_with_llm(item: Dict[str, Any]) -> Dict[str, Any]:
    """Use Llama 3.1 (via Groq) to generate structured insight for a single item."""
    prompt = (
        "You are an AI research analyst. Analyze this AI development and respond with "
        "ONLY valid JSON — no markdown, no extra text.\n\n"
        f"Title: {item['title']}\n"
        f"Description: {item['description']}\n"
        f"Source: {item['source']}\n\n"
        "Return exactly this JSON structure:\n"
        "{\n"
        '  "title": "Clean, readable title (max 80 chars)",\n'
        '  "summary": "1-2 sentences in plain, natural language explaining what this project or paper is, what problem it solves, and what makes it interesting. Write as if explaining to a curious non-expert.",\n'
        '  "key_innovation": "The core technical breakthrough or novel contribution in one sentence",\n'
        '  "why_it_matters": "Why this is significant for AI and the broader tech landscape",\n'
        '  "real_world_use_case": "One specific, concrete real-world application"\n'
        "}"
    )

    async with _sem:
        response = await groq_client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=[{"role": "user", "content": prompt}],
            response_format={"type": "json_object"},
            max_tokens=500,
            temperature=0.3,
        )

    enriched = json.loads(response.choices[0].message.content)
    enriched["url"] = item["url"]
    enriched["source"] = item["source"]
    enriched["description"] = item.get("description", "")
    return enriched


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.get("/api/developments")
async def get_developments(
    domain: Optional[str] = Query(default=None, min_length=1, max_length=100)
):
    """
    Fetch, deduplicate, and enrich AI developments.
    Pass ?domain=<term> to search a specific AI domain.
    Omit domain for the general latest-AI-developments feed.
    """
    if domain:
        fetch_results = await asyncio.gather(
            fetch_arxiv_by_domain(domain),
            fetch_huggingface_models_by_domain(domain),
            fetch_github_repos_by_domain(domain),
            return_exceptions=True,
        )
    else:
        fetch_results = await asyncio.gather(
            fetch_arxiv_papers(),
            fetch_huggingface_papers(),
            fetch_github_repos(),
            return_exceptions=True,
        )

    source_names = ["arXiv", "Hugging Face", "GitHub"]
    all_items: List[Dict[str, Any]] = []
    source_errors: List[str] = []

    for name, result in zip(source_names, fetch_results):
        if isinstance(result, Exception):
            source_errors.append(f"{name}: {str(result)}")
        else:
            all_items.extend(result)

    if not all_items:
        raise HTTPException(
            status_code=503,
            detail=f"All data sources failed. Errors: {'; '.join(source_errors)}",
        )

    unique_items = deduplicate(all_items)
    selected = unique_items[:12]

    enrich_results = await asyncio.gather(
        *[enrich_with_llm(item) for item in selected],
        return_exceptions=True,
    )

    developments = [r for r in enrich_results if not isinstance(r, Exception)]
    failed_count = len(enrich_results) - len(developments)

    return {
        "developments": developments,
        "total": len(developments),
        "domain": domain,
        "source_errors": source_errors if source_errors else None,
        "enrichment_failures": failed_count if failed_count else None,
    }


# ---------------------------------------------------------------------------
# Context fetchers (README / model card / abstract)
# ---------------------------------------------------------------------------

async def _fetch_github_readme(repo_url: str) -> Optional[str]:
    match = re.search(r"github\.com/([^/]+/[^/?#]+)", repo_url)
    if not match:
        return None
    repo_path = match.group(1).rstrip("/")
    api_url = f"https://api.github.com/repos/{repo_path}/readme"
    headers = {"Accept": "application/vnd.github.v3+json"}
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(api_url, headers=headers)
        if r.status_code != 200:
            return None
    content = base64.b64decode(r.json()["content"]).decode("utf-8", errors="ignore")
    content = re.sub(r"!\[.*?\]\(.*?\)", "", content)          # strip images
    content = re.sub(r"\[!\[.*?\]\(.*?\)\]\(.*?\)", "", content)  # strip badge links
    content = re.sub(r"<[^>]+>", "", content)                  # strip HTML tags
    content = re.sub(r"\n{3,}", "\n\n", content).strip()
    return content[:4000]


async def _fetch_hf_model_card(model_url: str) -> Optional[str]:
    match = re.search(r"huggingface\.co/([^/?#]+(?:/[^/?#]+)?)", model_url)
    if not match:
        return None
    model_id = match.group(1).rstrip("/")
    readme_url = f"https://huggingface.co/{model_id}/raw/main/README.md"
    headers = {}
    if HF_API_KEY:
        headers["Authorization"] = f"Bearer {HF_API_KEY}"
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
        r = await client.get(readme_url, headers=headers)
        if r.status_code != 200:
            return None
    content = r.text
    content = re.sub(r"^---[\s\S]*?---\n", "", content).strip()  # strip YAML frontmatter
    content = re.sub(r"!\[.*?\]\(.*?\)", "", content)
    content = re.sub(r"\n{3,}", "\n\n", content).strip()
    return content[:4000]


@app.get("/api/context")
async def fetch_project_context(url: str = Query(...), source: str = Query(...)):
    """Fetch full README / model card for a project to enrich chat context."""
    try:
        if source == "GitHub":
            ctx = await _fetch_github_readme(url)
        elif source == "Hugging Face" and "/papers/" not in url:
            ctx = await _fetch_hf_model_card(url)
        else:
            ctx = None  # arXiv and HF papers already have their abstract
        return {"context": ctx}
    except Exception:
        return {"context": None}


# ---------------------------------------------------------------------------
# Chat
# ---------------------------------------------------------------------------

class ChatMessage(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    project: Dict[str, Any]
    messages: List[ChatMessage]
    message: str
    extra_context: Optional[str] = None


@app.post("/api/chat")
async def chat_about_project(req: ChatRequest):
    p = req.project
    system_prompt = (
        "You are a focused assistant for one specific AI project. "
        "You ONLY answer questions that are directly related to this project. "
        "If the user asks anything unrelated — general knowledge, other projects, coding help, personal questions, or any other topic — "
        "you must politely decline and redirect them back to the project. "
        "Never answer off-topic questions under any circumstances.\n\n"
        f"Project Title: {p.get('title', '')}\n"
        f"Source: {p.get('source', '')}\n"
        f"Summary: {p.get('summary', '')}\n"
        f"Key Innovation: {p.get('key_innovation', '')}\n"
        f"Why It Matters: {p.get('why_it_matters', '')}\n"
        f"Real-World Use Case: {p.get('real_world_use_case', '')}\n"
        f"Original Description: {p.get('description', '')}\n\n"
        "Answer project-related questions clearly and helpfully using the context above. "
        "For off-topic questions, respond with a short, friendly message like: "
        "'I'm only here to help with questions about [project title]. Is there something specific about this project you'd like to know?'"
    )

    if req.extra_context:
        system_prompt += f"\n\nFull Documentation:\n{req.extra_context}"

    messages: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for msg in req.messages:
        messages.append({"role": msg.role, "content": msg.content})
    messages.append({"role": "user", "content": req.message})

    response = await groq_client.chat.completions.create(
        model="llama-3.1-8b-instant",
        messages=messages,
        max_tokens=700,
        temperature=0.7,
    )

    return {"response": response.choices[0].message.content}


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "keys_configured": {
            "groq": bool(GROQ_API_KEY),
            "huggingface": bool(HF_API_KEY),
            "github": bool(GITHUB_TOKEN),
        },
    }
