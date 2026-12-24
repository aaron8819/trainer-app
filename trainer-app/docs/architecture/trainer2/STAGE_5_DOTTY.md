# Trainer and Dotty feasibility

**Decision** — Try the signed-in cloud browser first, independently of release. Reuse the Recipe Genie experiment on codex/dotty-poc (05a64ca, docs/dotty-integration-proposal.md). The same Pro account is the intended environment. No new subscription, AI runtime, plugin host or data store is required for the browser trial.

[OpenAI documents cloud browser access from a phone](https://learn.chatgpt.com/docs/dots/computers-and-apps). Dotty needs its own sign-in. The phone's Trainer cookie, profile and reflections do not transfer. The user handles authentication privately. A [connected computer](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot) and workflow skill could reuse a local session while that computer is available. A skill alone grants no access. [WebMCP](https://learn.chatgpt.com/blog/webmcp-with-dots) is a candidate for structured actions in the authenticated page. Availability, discovery and session continuity in this particular Dotty account remain unproven.

## Shared proof with Recipe Genie

1. On an approved synthetic HTTPS origin, use the phone to ask Dotty to open a private page, hand off sign-in and report a known synthetic record. Repeat after closing the conversation and with the PC off. Test expired access and sign-out. Record browser, account capability, latency and errors in the same format for both apps.
2. Compare three known sessions, a skipped day, a corrected set and a deload to Trainer readback. Try the existing program history UI first. Check whether the dot discovers a read-only site tool. If supported, expose the same bounded evidence operation through a same-origin wrapper. Fail closed on blocked access or stale data. Never put credentials in instructions.
3. Before cross-device feedback, add owner-scoped, versioned profile and reflection operations to Trainer. Offer an explicit import of device data and resolve conflicts visibly. Store decisions and follow-up outcomes there. Conversation memory may suggest questions but cannot override saved records.
4. First write trial should save one editable synthetic draft, confirm by reading it back and replay the same action to check idempotency. Only after that test an explicit future-only amendment preview. Require a fresh approval tied to affected positions, version and before/after values. Re-preview on drift. A question grants no permission. Never activate, correct results, start, finish or discard through the integration.

Pass only after repeatable phone reads, clean refusal after expiry, accurate evidence and one explicitly approved idempotent write. Keep the existing manual exchange until then. Defer remote MCP hosting, paid services and direct database access.
