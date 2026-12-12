# API (Enterprise)

Read-only access to your organisation's records for your own systems.

## Keys

Create a key in **Admin → API keys** and choose its permissions. The key (`ihk_…`) is shown once. Send it as a
bearer token. Revoke it there at any time; revoked keys stop working immediately.

## GET /api/v1/travellers

Needs the **Read travellers** permission (`customers.read`).

```bash
curl -H "Authorization: Bearer ihk_..." https://<your-site>/api/v1/travellers
curl -H "Authorization: Bearer ihk_..." "https://<your-site>/api/v1/travellers?branch=<branch-id>"   # or branch=none
```

```json
{ "travellers": [ { "id": "…", "fullName": "…", "nationality": "…", "branchId": null,
                    "tripCount": 12, "countryCount": 7, "firstTrip": "2015-03-01", "lastTrip": "2024-11-20" } ] }
```

Only summary fields are returned — never passport numbers, photos or document files.

## Errors

| Status | Meaning |
|---|---|
| 401 | Missing, wrong or revoked key |
| 403 | The key lacks the permission, or your plan does not include API access |
