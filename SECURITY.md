# Security Policy

## Supported versions

Security fixes go into the latest release only. Update to the newest version, or pull `bernardogiordano/rewind:latest`, before you report a problem.

| Version | Supported |
|---|---|
| Latest release | Yes |
| Older releases | No |

## Reporting a vulnerability

Please do not open a public issue, pull request or discussion for a security problem.

Report it privately through [GitHub's vulnerability form](https://github.com/BernardoGiordano/rewind/security/advisories/new). You can also reach the form from the repository's **Security** tab with **Report a vulnerability**.

Include as much of this as you can:

- the Rewind version, and whether you run the Docker image or Node.js
- the authentication mode you use (single-user or multi-user)
- the steps or a request that reproduces the problem
- what an attacker gains from it

Remove passwords, API keys, session cookies, `SESSION_SECRET` and personal listening data from logs and screenshots first.

## What happens next

One person maintains Rewind in their spare time, so replies are best effort. You will get an answer in the private report. Once a fix is released, the advisory is published and credits you, unless you prefer to stay anonymous.

## Scope

These are in scope:

- the API server in `server/`
- the web app in `web/`
- the published Docker image `bernardogiordano/rewind`
- vulnerable dependencies that an attacker can reach through Rewind

These are out of scope:

- vulnerabilities in Navidrome, which belong in [its own project](https://github.com/navidrome/navidrome/security)
- access to the host, the `.env` file or the mounted database
- open access in single-user mode, which logs in every visitor by design

## Running Rewind safely

- Set `SESSION_SECRET` to a long random value, for example from `openssl rand -hex 32`. Do not rely on the `changeme` fallback in the example compose file. The secret encrypts session cookies, and those contain the user's Navidrome password or API key.
- Change `SESSION_SECRET` and restart Rewind to end every session if a cookie or the secret leaks.
- Serve Rewind over HTTPS when it is reachable outside your local network, and have the reverse proxy send `X-Forwarded-Proto` so that cookies are marked `Secure`.
- Put your own access control in front of single-user mode, because anyone who can open the page acts as the configured user.
- Keep the Navidrome data mounted read-only, as in the example compose file.
