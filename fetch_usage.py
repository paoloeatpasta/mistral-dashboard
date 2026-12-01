#!/usr/bin/env python3
"""Popola data/usage.json per la dashboard dei crediti Mistral.

Due modi:
  1. Admin API (solo piano Enterprise):  ADMIN_API_KEY=... python3 fetch_usage.py --month 5 --year 2026
  2. Snapshot manuale esportato dall'Admin Panel:  python3 fetch_usage.py --input export.json
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

BASE_URL = "https://api.mistral.ai/v1/admin"
DEFAULT_OUTPUT = os.path.join("data", "usage.json")

CATEGORIES = [
    "chat", "completion", "ocr", "audio", "audio_characters",
    "audio_agents", "connectors", "libraries_api", "vibe_code",
]


def admin_get(path, params, api_key):
    query = urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})
    url = f"{BASE_URL}{path}" + (f"?{query}" if query else "")
    req = urllib.request.Request(url, headers={"x-api-key": api_key, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise SystemExit(f"Errore Admin API {exc.code} su {path}: {body}")
    except urllib.error.URLError as exc:
        raise SystemExit(f"Impossibile raggiungere {url}: {exc.reason}")


def category_entry(raw, name):
    value = raw.get(name)
    if value is None:
        return {"name": name, "cost": 0, "input_tokens": 0, "output_tokens": 0}
    if isinstance(value, dict):
        return {
            "name": name,
            "cost": value.get("cost", value.get("amount", 0)) or 0,
            "input_tokens": value.get("input_tokens", 0) or 0,
            "output_tokens": value.get("output_tokens", 0) or 0,
        }
    if isinstance(value, (int, float)):
        return {"name": name, "cost": value, "input_tokens": 0, "output_tokens": 0}
    return {"name": name, "cost": 0, "input_tokens": 0, "output_tokens": 0}


def normalize_admin(raw_usage, spend_limit, vibe_stats, month, year):
    period = raw_usage.get("period") or {}
    categories = [category_entry(raw_usage, name) for name in CATEGORIES]
    total_cost = raw_usage.get("total_cost")
    if total_cost is None:
        total_cost = sum(c["cost"] for c in categories)
    input_tokens = raw_usage.get("input_tokens") or sum(c["input_tokens"] for c in categories)
    output_tokens = raw_usage.get("output_tokens") or sum(c["output_tokens"] for c in categories)

    vibe = {"sessions": 0, "active_users": 0, "input_tokens": 0, "output_tokens": 0, "cached_tokens": 0, "tool_calls": 0, "daily": []}
    if vibe_stats:
        vibe.update({
            "sessions": vibe_stats.get("sessions", 0) or 0,
            "active_users": vibe_stats.get("active_users", 0) or 0,
            "input_tokens": vibe_stats.get("input_tokens", 0) or 0,
            "output_tokens": vibe_stats.get("output_tokens", 0) or 0,
            "cached_tokens": vibe_stats.get("cached_tokens", 0) or 0,
            "tool_calls": vibe_stats.get("tool_calls", 0) or 0,
        })
        daily = vibe_stats.get("daily") or vibe_stats.get("series") or []
        vibe["daily"] = [
            {
                "date": d.get("date") or d.get("day") or "",
                "sessions": d.get("sessions", 0) or 0,
                "input_tokens": d.get("input_tokens", 0) or 0,
                "output_tokens": d.get("output_tokens", 0) or 0,
            }
            for d in daily
        ]

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "admin-api",
        "organization": raw_usage.get("organization") or os.environ.get("MISTRAL_ORG", ""),
        "currency": raw_usage.get("currency", "EUR"),
        "billing_period": {
            "start_date": period.get("start_date") or (f"{year}-{month:02d}-01" if month and year else ""),
            "end_date": period.get("end_date") or "",
        },
        "plan": {"name": os.environ.get("MISTRAL_PLAN", ""), "vibe_monthly_allowance": None, "api_monthly_allowance": None},
        "credits": {"balance": None, "currency": raw_usage.get("currency", "EUR")},
        "spend_limit": spend_limit,
        "totals": {"cost": total_cost, "input_tokens": input_tokens, "output_tokens": output_tokens},
        "categories": categories,
        "daily": [],
        "by_model": [],
        "vibe": vibe,
        "raw": {"usage": raw_usage, "spend_limit": spend_limit, "vibe": vibe_stats},
    }


def load_snapshot(path):
    with open(path, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    data.setdefault("generated_at", datetime.now(timezone.utc).isoformat())
    data.setdefault("source", "snapshot")
    data.setdefault("currency", "EUR")
    data.setdefault("categories", [])
    data.setdefault("daily", [])
    data.setdefault("by_model", [])
    data.setdefault("vibe", {})
    data.setdefault("plan", {})
    data.setdefault("credits", {})
    data.setdefault("totals", {})
    data.setdefault("billing_period", {})
    return data


def main():
    parser = argparse.ArgumentParser(description="Recupera o importa i dati di consumo Mistral per la dashboard.")
    parser.add_argument("--input", help="File JSON esportato manualmente (Admin Panel) o già in formato dashboard.")
    parser.add_argument("--output", default=DEFAULT_OUTPUT, help=f"Percorso di output (default: {DEFAULT_OUTPUT}).")
    parser.add_argument("--api-key", default=os.environ.get("ADMIN_API_KEY"), help="Admin API key (default: env ADMIN_API_KEY). Solo piano Enterprise.")
    parser.add_argument("--month", type=int, help="Mese di fatturazione (1-12).")
    parser.add_argument("--year", type=int, help="Anno di fatturazione.")
    parser.add_argument("--workspace-id", help="Limita il report Vibe a un workspace.")
    args = parser.parse_args()

    if args.input:
        data = load_snapshot(args.input)
    else:
        if not args.api_key:
            raise SystemExit("Fornisci --input <file.json> oppure ADMIN_API_KEY (Admin API, solo Enterprise).")
        now = datetime.now(timezone.utc)
        month = args.month or now.month
        year = args.year or now.year
        raw_usage = admin_get("/usage", {"month": month, "year": year}, args.api_key)
        spend_limit = admin_get("/spend-limit", {}, args.api_key)
        vibe_stats = admin_get(
            "/analytics/vibe/usage/by_workspace",
            {"workspace_id": args.workspace_id},
            args.api_key,
        )
        data = normalize_admin(raw_usage, spend_limit, vibe_stats, month, year)

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2, ensure_ascii=False)
    print(f"Dati scritti in {args.output} ({len(data.get('categories', []))} categorie, fonte: {data.get('source')})")


if __name__ == "__main__":
    sys.exit(main())
