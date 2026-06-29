# Export staging folder

The backend writes snapshots here when you convert via the API:

- `latest-export.json` — full request + response
- `latest-export-payload.json` — plugin payload only (for `run-real-slug`)

Use `npm run ingest-export` to validate and stage a manual export file:

```bash
cd backend
npm run ingest-export -- --slug client-acme-home --payload path/to/your-export.json
npm run run-real-slug -- --slug client-acme-home --payload exports/ingested-client-acme-home.json --wp-url https://...
```

Do not commit customer-private JSON unless your policy allows it.
