# Answer Sheet Reader (خوانش پاسخ‌نامه)

A Persian, right-to-left web application for reading photographed three-choice answer sheets. One Bun process runs Elysia, serves the compiled TypeScript and Tailwind frontend, and handles multimodal extraction. Fonts and icons are served locally.

## Run locally

Install Bun 1.4.5 or newer with built-in `Bun.Image` support, then run:

```sh
bun install --frozen-lockfile
cp .env.example .env
# Set OPENAI_API_KEY in .env before requesting live extraction.
bun run dev
```

Open http://localhost:3000. For a normal start use `bun start`. Both commands rebuild the frontend. Development mode watches the backend. After editing frontend files, run `bun run build` and refresh the page.

## Model configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| AI_PROVIDER | openai | Installed provider adapter |
| AI_MODEL | gpt-4.1 | OpenAI model with image input and structured output support |
| OPENAI_API_KEY | empty | Server-side credential for live inference |
| OPENAI_API_BASE_URL | OpenAI API root | Optional base URL for a Responses-compatible provider |
| MODEL_TIMEOUT_SECONDS | 180 | Model deadline in whole seconds |
| PORT | 3000 | HTTP listening port |

For another provider, keep `AI_PROVIDER=openai`, set `OPENAI_API_BASE_URL` to its API root (for example `https://provider.example/v1`), and set its model ID and API key. The adapter appends `/responses`. The endpoint must support image input and JSON Schema output. Restart the server after changing the environment.

Extraction uses Vercel AI SDK 7 with `generateText`, a file message part with the image/png media type, and `Output.object` backed by Zod. The OpenAI Responses adapter requests high image detail and disables response storage with `store: false`. Provider-side data handling is subject to the provider's policies. The application processes uploads and responses in memory and does not log their contents.

## Workflow and API

Choose a file, use the mobile camera, or drop a single image. The preview stays local until the read button is pressed. Review the summary, warnings and status filters. Choose an option, blank or uncertain directly in each question row. The summary, filters and JSON exports reflect the corrections. The browser saves the latest review (answers and coverage warnings) in localStorage and syncs open tabs on the same origin. Use the clear-result action to remove the saved review. The uploaded photo stays out of browser storage. Copy or download exports every returned question in UTF-8 JSON. Clipboard access requires localhost or HTTPS and browser permission.

Send one multipart field named `file` to `POST /api/extract`. The server decodes JPEG, PNG or WebP, enforces a 12 MiB file limit and a 50-megapixel decode limit, applies EXIF orientation, and limits the longest edge to 3600 pixels without enlarging. Model calls use the configured deadline. Set any upstream reverse proxy read timeout above this deadline. API errors contain a Persian `error` message.

The extraction rules live in `src/prompt.ts`. Values 1, 2 and 3 represent Alef, Beh and Jim respectively. Blank and uncertain rows carry null. The server rejects duplicate numbers and incompatible status/value pairs, and sorts the validated rows by their printed question number. Coverage warnings accompany partial sheets.

## Verification

```sh
bun run typecheck
bun run test
bunx playwright install chromium
bun run test:e2e
```

Set CHROMIUM_PATH to use an existing Chromium executable. Browser tests run a local test-only server with simulated inference at mobile and desktop widths. They cover preview, explicit submission, retry, filtering, clipboard and download. API checks cover image formats, orientation, corrupt or oversized files, ambiguous and empty answers, duplicate rows and invalid model values.

The regression fixture in `tests/fixtures/rows-1-5.png` contains only the first five rows and their column labels from the second supplied sample. Visual inspection places question 5's tick in the Jim column (3). With OPENAI_API_KEY configured, the API suite sends this crop to the configured model and checks that result. Without a key, the live test is skipped. The mock data is confined to tests.
