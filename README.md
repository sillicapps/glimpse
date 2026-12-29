# glimpse

A simple visual builder for bio pages and artist sites. One `index.html`, no build step.

## Links

- **Builder:** https://sillicapps.github.io/glimpse/
- **Templates:** https://sillicapps.github.io/glimpse/templates
- **Features:** https://sillicapps.github.io/glimpse/features
- **For students:** https://sillicapps.github.io/glimpse/students
- **For business:** https://sillicapps.github.io/glimpse/business
- **Help:** https://sillicapps.github.io/glimpse/help
- **Shortcuts:** https://sillicapps.github.io/glimpse/shortcuts
- **Your designs:** https://sillicapps.github.io/glimpse/designs
- **What's new:** https://sillicapps.github.io/glimpse/whats-new
- **About:** https://sillicapps.github.io/glimpse/about
- **Privacy:** https://sillicapps.github.io/glimpse/privacy
- **Accounts server:** https://glimpse-accounts.alijahpatton9.workers.dev

Each design has its own address: `/glimpse/<design id>/editor`. The link opens it on your own devices (sign in on a new one). It isn't a share link.

## Files

- `index.html`: the whole builder
- `404.html`: makes design links work on GitHub Pages
- `worker.js`: Cloudflare Worker for sign-up and sign-in (D1 binding named `DB`)
- `wrangler.toml`: Worker configuration

## Accounts

Username and password only, no email. Pages are encrypted in the browser before upload. Keep your recovery code, because nobody can reset a password without it.
