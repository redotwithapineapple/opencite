# OpenCite

<img src="public/logo.png" width="112" alt="OpenCite logo" />

OpenCite is an open-source research studio. It searches OpenAlex, builds a citation graph, and adds reading tools, a study workspace, collections, and a comparison matrix.

## Screenshots

### Live search with the citation graph

Search real papers from OpenAlex and see the works that came before and after the one in focus.

![OpenCite Discover view with live search results and the citation graph](public/screenshots/01-citation-graph.png)

### Reading view with citations and the research copilot

Read the abstract, copy BibTeX, APA or MLA citations, and ask the copilot to break a paper down.

![OpenCite reading drawer with BibTeX citation and copilot actions](public/screenshots/02-paper-drawer.png)

### Study studio

Explain an idea in plain words, get a tutor's note, and turn gaps into flashcards, with formulas rendered in KaTeX.

![OpenCite Study studio with Feynman recall feedback and rendered formulas](public/screenshots/03-study-board.png)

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
