# Case study: multi-model AI chat portal

> Own demo project by Zain Ul Abideen, built with Claude. Not client work.

A branded chat portal where staff give out time-limited codes with a spending cap, and students use Claude, GPT and Gemini in one place.

▶️ [Demo video (46 s)](docs/demo.mp4)

## Problem
Training centres want to offer AI tools without giving every student an account or risking an open-ended bill. Simple portals check the balance before a message and subtract after it, so a few messages at once can spend far more than allowed.

## What I built
1. Access codes in minutes, hours or days that start at first use, with a budget and device limit
2. Streaming chat with Claude, GPT and Gemini, switchable in the same conversation
3. A usage bar based on real token counts, with money reserved before each reply
4. An admin panel for codes, staff, logo, colour, font and banner slides
5. English, Chinese and Bahasa Indonesia, light and dark, desktop and phone
6. One-command deployment with Docker, Postgres and automatic https

## Results
Tested on 24 Dec 2026 with fake providers that speak the three real streaming formats.

| Measure | Result |
|---|---|
| API, database and unit tests | 34 of 34 |
| Browser tests | 4 of 4 |
| Ten messages at once on a $0.02 code | never over budget |
| Charge when a provider fails | $0 |

![Chat](docs/chat.png)

## Upwork fields
- **Title** (38/40): AI chat portal with timed access codes
- **Role:** Sole developer, own demo project (not client work)
- **Description** (504/600): A branded ChatGPT-style portal for training centres. Staff create access codes that last minutes or days and carry a spending limit. Students chat with Claude, GPT or Gemini, switch models in the same conversation and see a 0-100% usage bar. The cost of each reply is reserved before it starts, so even ten messages at once can't overspend a code. Admins change the logo, colour, font and banner. English, Chinese and Bahasa Indonesia, dark mode, and one-command Docker deployment for Hetzner or any VPS.
- **Skills:** Next.js, TypeScript, PostgreSQL, AI Chatbot, Docker
