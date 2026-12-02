## Summary
<!-- Briefly describe what this pull request changes and why. -->

## Security & Secret Protection Checklist
- [ ] No API keys, tokens, passwords, private keys, service-account JSONs, or `.env` files are included.
- [ ] Any new configuration keys use placeholders only in `.env.example`.
- [ ] No private/server-only credentials use `VITE_` or `NEXT_PUBLIC_` prefixes.
- [ ] Changes do not print secrets, credentials, or sensitive user input in logs or URLs.

## Verification
- [ ] `node .github/scripts/check-secrets.mjs` passes
- [ ] `npm run lint` passes
- [ ] `npm run build` passes
