# Security policy

Finwise stores personal financial data on the user's own computer, so security reports are taken seriously.

## Reporting a problem
Please **do not open a public issue** for security problems. Instead use GitHub's private reporting:
**Security → Report a vulnerability** on this repository.

Include what you found, how to reproduce it, and which version and OS you used. Please don't include real financial data.

## Scope
- Reading or writing files outside the Finwise data folder
- Code running from a crafted import file (CSV, Finwise export, Actual export)
- Data being sent anywhere over the network (Finwise makes no network calls)

## Known limits
- v0.1 has **no app lock and no encryption at rest**: anyone with access to your computer account can read the data folder. App lock and encryption are planned for v0.2.
- Builds are not code-signed yet.
