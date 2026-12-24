# Form Integration Notes

Current forms are client-side validated and open a `mailto:` draft. They do not transmit information to a server. This is intentionally transparent and avoids claiming that a request has been delivered.

For production integration:
- Create a server-side endpoint or select a reputable form provider.
- Validate and sanitise all fields server-side.
- Add rate limiting and spam protection.
- Use HTTPS.
- Store only information needed for the enquiry.
- Update the Privacy Policy to reflect the actual provider, storage, access and retention.
- Do not expose private API keys in browser JavaScript.
