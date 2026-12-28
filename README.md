# glimpse

A simple visual builder for bio pages and artist sites. One `index.html`, no build step.

## Links

- **Builder:** https://sillicapps.github.io/glimpse/
- **Accounts server:** https://glimpse-accounts.alijahpatton9.workers.dev

## Files

- `index.html`: the whole builder
- `worker.js`: Cloudflare Worker for sign-up and sign-in (D1 binding named `DB`)
- `wrangler.toml`: Worker configuration

## Accounts

Username and password only, no email. Pages are encrypted in the browser before upload. Keep your recovery code, because nobody can reset a password without it.
