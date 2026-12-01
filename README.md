# Mistral Credits Dashboard

Dashboard single-page (nessun build) per visualizzare l'utilizzo dei crediti e delle quote di **Mistral Vibe** e della **Mistral API** di una Organization.

## Avvio rapido

```bash
python3 -m http.server 8000
```

Poi apri <http://localhost:8000>. Senza `data/usage.json` la dashboard mostra i dati di esempio in `data/usage.sample.json`.

## Aggiornare i dati

### 1. Admin API (solo piano Enterprise)

Crea una Admin API key nell'Admin Panel, poi:

```bash
export ADMIN_API_KEY="..."
python3 fetch_usage.py --month 5 --year 2026
```

Lo script interroga:

- `GET /v1/admin/usage?month=&year=` — spesa per categoria (`chat`, `completion`, `ocr`, `audio`, `connectors`, `libraries_api`, `vibe_code`, ...)
- `GET /v1/admin/spend-limit` — limite di spesa dell'organizzazione
- `GET /v1/admin/analytics/vibe/usage/by_workspace` — analytics Vibe Code (sessioni, utenti, token)

### 2. Snapshot manuale dall'Admin Panel (tutti i piani)

Se non sei su piano Enterprise, esporta i dati da [Admin Panel › API › Usage](https://admin.mistral.ai/organization/usage), [Subscription](https://admin.mistral.ai/subscription) e [Billing](https://admin.mistral.ai/organization/billing) in un file JSON conforme allo schema sotto, poi:

```bash
python3 fetch_usage.py --input mio_export.json
```

## Schema di `data/usage.json`

Vedi `data/usage.sample.json` per un esempio completo. Campi principali:

| Campo | Descrizione |
| --- | --- |
| `billing_period` | `start_date` / `end_date` del periodo di fatturazione |
| `currency` | valuta (es. `EUR`) |
| `plan` | `name`, `vibe_monthly_allowance`, `api_monthly_allowance` (quote mensili incluse) |
| `credits` | saldo `balance` dei crediti prepagati (pay-as-you-go) |
| `totals` | `cost`, `input_tokens`, `output_tokens` del periodo |
| `categories` | array `{name, cost, input_tokens, output_tokens}` |
| `daily` | serie giornaliera `{date, cost, vibe_cost, api_cost}` |
| `by_model` | spesa per modello `{model, cost, input_tokens, output_tokens}` |
| `vibe` | KPI Vibe Code + serie `daily` `{date, sessions, input_tokens, output_tokens}` |

## Struttura

```
index.html               pagina della dashboard
assets/style.css         tema scuro
assets/app.js            rendering (Chart.js via CDN)
fetch_usage.py           recupera/importa i dati in data/usage.json
data/usage.sample.json   dati di esempio
data/usage.json         dati reali (gitignored)
```

## Note

- L'Admin API è disponibile solo sui piani Enterprise; sugli altri piani usa lo snapshot manuale dall'Admin Panel.
- Su Free mode la quota API non esiste: le chiamate API richiedono pay-as-you-go con crediti prepagati (HTTP 402, codice 2314, finché non sono abilitati).
- Nessuna chiave viene salvata nel repo: `data/usage.json` e `.env` sono in `.gitignore`.
