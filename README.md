# Multi-model AI chat portal with access codes

A ChatGPT-style portal you can put your own brand on. Staff hand out codes that last minutes or days and carry a spending limit. Students chat with Claude, GPT or Gemini and see one usage bar.

> Own demo project by Zain Ul Abideen, built with Claude. Not client work.

## Demo
🌐 **Live URL and test code:** _add after deploying_
▶️ **Loom (3 min):** _add link after recording_

🎬 **Demo video:** [docs/demo.mp4](docs/demo.mp4) · **Case study:** [CASE_STUDY.md](CASE_STUDY.md)

![Chat](docs/chat.png)
*Demo mode: with no API keys, replies come from a script and say so.*

## What it does
- **Chat** with streaming, Stop, saved conversations, Markdown, and switching models inside one conversation
- **Access codes** in minutes, hours or days, starting at first use, with a budget and a device limit. Staff can extend or revoke them at any time
- **Usage bar** from 0 to 100%, from each provider's own token counts and prices
- **Admin panel:** codes, name, logo, colour, font and banner slides, plus staff accounts with two roles
- **English, Chinese and Bahasa Indonesia**, light and dark, on phone and desktop

![Admin](docs/admin.png)

## Details that matter
| Risk | How it is handled |
|---|---|
| Ten messages at once overspend a code | The highest possible cost is reserved under a row lock before a reply starts, then swapped for the real cost |
| The student presses Stop | The provider request is cancelled and the tokens used so far are charged |
| The provider fails | Nothing is charged, and the message returns to the text box |
| A leaked database | Codes and sessions are stored as hashes, passwords with scrypt |
| Guessing codes | 60-bit codes, and 10 wrong tries block the address for 10 minutes |
| A brand colour that is hard to read | Text on it, and the colour used as text, are adjusted to stay readable |
| Scripts in replies or uploads | Strict content policy, no HTML or remote images in replies, uploads checked by content |

## Tests
34 tests run the built app over HTTP with a real Postgres, against fake providers that speak the Claude, OpenAI and Gemini streaming formats. 4 browser tests cover the staff and student journeys.

**Not tested yet:** calls to the real providers, because this build had no API keys. Send one message per model after adding yours.

## Stack
Next.js 16 · React 19 · TypeScript · Postgres · Docker · Caddy. The provider clients are plain `fetch`, with no SDKs.

```
app/api/chat        reserve → stream → settle
lib/budget.ts       reservations and cost
lib/codes.ts        access codes and sessions
lib/providers.ts    the three streaming formats and the demo script
lib/branding.ts     theme checks and readable colours
config/models.json  models and prices
db/migrations       schema, applied on every start
```

## Deploy on a Hetzner server (or any VPS)
1. Create a small Ubuntu server, install Docker, and point your domain's A record to its IP address. Open ports 80 and 443.
2. ```bash
   git clone https://github.com/zain-hash-code/multi-model-chat-portal && cd multi-model-chat-portal
   cp .env.example .env && nano .env        # domain, passwords, API keys
   docker compose up -d --build
   ```
3. Open `https://your-domain/admin`, sign in, and make a code. Caddy gets the https certificate by itself.

Back up with `docker compose exec db pg_dump -U portal portal > backup.sql`. Update with `git pull && docker compose up -d --build`.

## Run it on your computer
Needs Node 20.9+ and Postgres.
```bash
npm install
export DATABASE_URL=postgres://user:password@127.0.0.1/portal ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='at least 12 characters'
npm run migrate && npm run dev               # http://localhost:3000 and /admin
```
For the tests, create a second database with "test" in its name (it is wiped), then:
```bash
export TEST_DATABASE_URL=postgres://user:password@127.0.0.1/portal_test
npm run build && npm test
npx playwright install chromium && npm run e2e
```

## Limits
- Prices are in [`config/models.json`](config/models.json) as of December 2026. Change them when a provider does.
- Input tokens are estimated before a reply starts, so the last message can pass a code's budget by a fraction of a cent.
- Everyone sharing one code sees the same conversations. Give each person their own.
- No payments. Codes are given out by staff, so there is no Stripe checkout.
