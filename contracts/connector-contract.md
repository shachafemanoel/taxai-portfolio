# Connector Contract

All connector routes return the shared API envelope:

```json
{ "success": true, "data": {}, "error": null, "meta": { "request_id": "req_..." } }
```

Errors use `success: false` with `{ code, message }`.

## Google

`GET /api/connector/google/status`

```json
{
  "connected": true,
  "email": "user@example.com",
  "scopes": ["https://www.googleapis.com/auth/gmail.readonly"],
  "authError": false,
  "revoked": false,
  "lastCheckedAt": "2026-07-08T00:00:00.000Z",
  "ok": true,
  "status": "ok"
}
```

`GET /api/connector/google/auth-url`

```json
{ "auth_url": "https://accounts.google.com/o/oauth2/v2/auth?..." }
```

`POST /api/connector/google/disconnect`

```json
{ "disconnected": true }
```

## Gmail

`GET /api/connector/gmail/search?q=...&max_results=25`

```json
{ "messages": [{ "id": "msg_1", "threadId": "thread_1" }] }
```

`GET /api/connector/gmail/message/{messageId}` returns the Gmail API message
resource.

`GET /api/connector/gmail/attachment/{messageId}/{attachmentId}`

```json
{ "message_id": "msg_1", "attachment_id": "att_1", "data": "base64url", "size": 1234 }
```

## Drive

`GET /api/connector/drive/folders?parent_id=...`

```json
{ "folders": [{ "id": "folder_1", "name": "VEGA", "webViewLink": "https://drive.google.com/..." }] }
```

`POST /api/connector/drive/upload` accepts multipart `file` plus optional
`parent_id`.

```json
{ "id": "file_1", "webViewLink": "https://drive.google.com/..." }
```

`POST /api/connector/drive/share`

```json
{ "file_id": "file_1", "web_view_link": "https://drive.google.com/..." }
```
