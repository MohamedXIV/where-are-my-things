<div align="center">
  <img src="public/icon.svg" alt="Where Are My Things? icon" width="96" />
  <h1>أين أشيائي؟ · Where Are My Things?</h1>
  <p><strong>Everything has a place. Now you can remember where.</strong></p>
  <p>A photo-first, AI-assisted personal and family inventory and travel packing companion.</p>
  <img alt="Early prototype" src="https://img.shields.io/badge/status-early%20prototype-0F6B66" />
  <img alt="React and TypeScript" src="https://img.shields.io/badge/React-TypeScript-3178C6" />
  <img alt="Local-first" src="https://img.shields.io/badge/local--first-Dexie-536D66" />
  <img alt="Arabic and English" src="https://img.shields.io/badge/languages-AR%20%2F%20EN-0F6B66" />
  <p><a href="#quick-start">Quick start</a> · <a href="docs/ROADMAP.md">Roadmap</a> · <a href="docs/ARCHITECTURE.md">Architecture</a></p>
</div>

## A little less searching, a little more living

Where did we put the spare key? Which box contains the winter clothes? Did we pack the charger — and in which bag?

Take a photo, record where it lives, find it later, and move it when life changes.

> <span dir="rtl">صوّر حاجتك، سجّل مكانها، واعثر عليها بسهولة. جهّز شنط السفر من غير ما تنسى حاجة.</span>

## Explore the prototype

| Experience | What it does |
| --- | --- |
| My things | Organize belongings with photos, tags and quantities |
| Places & containers | Browse rooms, drawers, nested boxes and bags |
| Find anything | Search locally in Arabic and English |
| Quick move | Record a movement and its history |
| Trips | Plan packing lists, organize bags, pack and unpack |
| Offline workspace | Persist data locally using IndexedDB |
| Utilities | Explore QR labels and initial ZIP backup/restore |

## Status & trust

An **early local-first prototype**, not a production-ready cloud service. Supabase schema, policies, an outbox and Gemini integration scaffolding are present. Real account workflows, complete two-way synchronization, image transfer, multi-user authorization, native Android packaging and deployed AI are not verified. Do not store sensitive or irreplaceable data yet.

See the [release roadmap](docs/ROADMAP.md). Core features must remain useful without AI.

## Quick start

Use a recent Bun release compatible with the committed lockfile.

```bash
bun install --frozen-lockfile
bun run dev
```

Open the URL printed by Vite. Without Supabase configuration, the app runs locally with demo data.

```bash
bun run lint
bun run tsx --test src/domain/__tests__/domain.test.ts
bun run build
```

For optional cloud development, copy `.env.example` to `.env.local` and follow the [setup guide](docs/ARCHITECTURE.md), using an isolated Supabase test project. Never expose service-role or Gemini keys.

PWA and Capacitor configuration are present; a real Android APK is not yet verified.

## Technology

React · TypeScript · Vite · Tailwind CSS · Dexie · Supabase · Gemini · Capacitor

## Project documentation

- [Product vision](docs/PRODUCT_SPEC.md)
- [Architecture and setup](docs/ARCHITECTURE.md)
- [Roadmap and release gates](docs/ROADMAP.md)
- [Contributing](CONTRIBUTING.md)
- [Security and privacy](SECURITY.md)

**Private by default. Photo-first. Mobile-first. Bilingual. Useful offline. AI is a helper, not a requirement.**

---

<sub>Built for real homes, real families, and all the things we put somewhere safe.</sub>
