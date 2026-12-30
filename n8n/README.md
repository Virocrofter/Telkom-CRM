# n8n production ingestion (coming after the prototype demo)

The prototype's **Simulate Meta lead** button and the future production n8n
workflow call the **same** Supabase RPC: `public.ingest_lead_event`.
Idempotency (exact event retries), repeat-phone suppression and
`message_log` queuing all live in that one atomic Postgres transaction, so
demo and production behaviour cannot drift apart.

## Production flow (n8n)

1. **Meta Lead Ads webhook trigger** receives a new lead event.
2. **HTTP Request node** fetches lead details from the Meta Graph API
   (name, phone, email, suburb, package, campaign) using the page token.
3. **HTTP Request node** calls Supabase:
   `POST {SUPABASE_URL}/rest/v1/rpc/ingest_lead_event`
   with header `Authorization: Bearer {SERVICE_ROLE_KEY}` (n8n credential —
   never in the browser or `VITE_` variables) and body:
   ```json
   {
     "p_event_key": "<stable per Meta event — e.g. Meta leadgen_id or a hash of the event id>",
     "p_leadgen_id": "<Meta leadgen_id>",
     "p_full_name": "...", "p_phone": "...", "p_email": "...",
     "p_suburb": "...", "p_package": "...", "p_campaign": "..."
   }
   ```
   The `p_event_key` MUST be stable across Meta webhook retries so retries
   resolve to `outcome = 'duplicate_event'` instead of creating extra leads.
4. **Branch on the returned jsonb:**
   - `inserted = true` → staff alert (WhatsApp/Telegram/email to the team).
   - `whatsapp_queued = true` → send the real WhatsApp template via the
     WhatsApp Cloud API, then update that exact row by `message_log_id`:
     `update message_log set status = 'sent'/'delivered'/'failed', error_text = ...`
     using the service_role key.
   - `outcome = 'repeat_enquiry'` → no welcome message; optionally notify the
     existing lead's owner to follow up.

## Why one RPC

- Atomic: a failure anywhere rolls back `webhook_events`, `leads` and
  `message_log` together.
- Idempotent: duplicate `event_key` → `duplicate_event`, zero side effects.
- Repeat-safe: existing `phone_key` → `is_repeat_enquiry = true` and the
  welcome message is suppressed in the same transaction.
- Secure: the RPC only executes for `is_active_staff()` (authenticated demo
  UI) or `auth.role() = 'service_role'` (n8n). No table INSERT/UPDATE/DELETE
  policies exist for clients.
