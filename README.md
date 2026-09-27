# Pixel Forge AI

Generate pixel art game assets (characters, weapons, props, vehicles) and animation frames with Gemini, with automatic green-screen background removal.

## Setup

Requires Node.js 18+.

```bash
npm install
cp .env.example .env.local   # then set GEMINI_API_KEY
npm run dev                  # http://localhost:3000
```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | Type-check with `tsc` |

## Structure

```
src/
  App.tsx                  # App flow: prompt -> baseline -> animation dashboard
  components/              # SpriteCard, AnimationPreview
  services/geminiService.ts  # Gemini/Imagen calls
  services/imageProcessor.ts # Canvas chroma-key background removal
  types.ts
```
