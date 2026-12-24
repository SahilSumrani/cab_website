# Security and credentials

Never commit environment files, private keys, credentials, production data, location histories or backups. Example configuration must contain placeholders only. Git-ignore rules do not encrypt files and do not remove credentials from existing Git history.

Use private backend environment configuration for database, Redis, session, MSG91, Google server and Web Push private credentials. Browser Maps configuration requires its own appropriately restricted public browser key. Never expose backend keys through NEXT_PUBLIC_* or VITE_*.

For a security concern, do not publish credentials or private customer data in a public issue. Use a private GitHub security report if the repository owner enables that feature. Rotate any credential accidentally disclosed through an appropriate provider process; removing a file alone is insufficient.

This MVP has not received a production security certification or capacity verification. See docs/public/VERCEL.md for known deployment limitations.
