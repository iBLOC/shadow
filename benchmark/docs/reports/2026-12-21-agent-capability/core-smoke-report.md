# Benchmark report — core-smoke

generated: unix-1797839044 · repeat: 1 (pass^k = all repeats pass)

## Summary

| agent | passed | failed | skipped | pass-rate | pass^k | median s |
|---|---|---|---|---|---|---|
| shadow-desktop-agentic | 0 | 10 | 0 | 0% | 0% | 240.01 |

## Task matrix

| task | shadow-desktop-agentic |
|---|---|
| arithmetic | ✗ |
| code-fix-python | ✗ |
| code-fix-rust-sha | ✗ |
| code-implement-python | ✗ |
| extraction | ✗ |
| format-following | ✗ |
| json-output | ✗ |
| letter-count | ✗ |
| rate-problem | ✗ |
| sql | ✗ |

## Failure details

- **shadow-desktop-agentic / arithmetic** (rep0): agent 'shadow-desktop-agentic' failed: task timed out after 600s
- **shadow-desktop-agentic / rate-problem** (rep0): agent 'shadow-desktop-agentic' failed: task timed out after 600s
- **shadow-desktop-agentic / letter-count** (rep0): agent 'shadow-desktop-agentic' failed: webdriver POST /session: error sending request for url (http://127.0.0.1:4445/session)
- **shadow-desktop-agentic / extraction** (rep0): agent 'shadow-desktop-agentic' failed: webdriver POST /session: error sending request for url (http://127.0.0.1:4445/session)
- **shadow-desktop-agentic / json-output** (rep0): agent 'shadow-desktop-agentic' failed: webdriver POST /session: error sending request for url (http://127.0.0.1:4445/session)
- **shadow-desktop-agentic / format-following** (rep0): agent 'shadow-desktop-agentic' failed: webdriver POST /session: error sending request for url (http://127.0.0.1:4445/session)
- **shadow-desktop-agentic / sql** (rep0): agent 'shadow-desktop-agentic' failed: instruction never rendered as a user bubble after 3 attempts
- **shadow-desktop-agentic / code-fix-python** (rep0): agent 'shadow-desktop-agentic' failed: task timed out after 240s
- **shadow-desktop-agentic / code-implement-python** (rep0): agent 'shadow-desktop-agentic' failed: task timed out after 240s
- **shadow-desktop-agentic / code-fix-rust-sha** (rep0): agent 'shadow-desktop-agentic' failed: task timed out after 600s
