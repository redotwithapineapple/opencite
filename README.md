# OpenCite

OpenCite is an open-source research studio. It searches OpenAlex, builds a citation graph, and adds reading tools, a study workspace, collections, and a comparison matrix.

## Features

- Live OpenAlex search with filters: year range, OA PDFs only, minimum citations, sorting.
- Force-directed citation graph with zoom, pan, hover, and click-to-focus.
- Reading drawer with paper metadata, PDF/DOI links, BibTeX/APA/MLA export, and related works.
- Collections, flashcards, Feynman recall, sticky-note study board, and concept maps.
- Publik sign-in, usage counting, bug reports, and AI chat via own API key fallback.

## Tech

- Next.js 16 (App Router), React 19, TypeScript.
- d3-force for the graph.
- KaTeX from CDN for math.
- lucide-react for icons, marked and dompurify for rendering.

## Setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Set optional environment variables from `.env.example`.
4. Run `npm run dev`.

## Scripts

- `npm run dev` — local dev server.
- `npm run build` — production build.
- `npm run typecheck` — TypeScript check.

## Environment variables

- `OPENALEX_API_KEY` (optional)
- `OPENALEX_MAILTO` (optional)
- `PUBLIK_APP_TOKEN`
- `PUBLIK_INSTALL_SECRET`
- `PUBLIK_ORIGIN` (optional)

## License

MIT
