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

Open http://localhost:3000. For a normal start use `bun start`. Both commands rebuild the frontend. Development mode watches the backend. After editing frontend files, run `bun run build` and reload. If a service worker already controls the page, accept the update when prompted or close and reopen all app tabs.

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

Extraction uses Vercel AI SDK 7 with `streamText` or `generateText`, a file message part with the image/png media type, and `Output.object` backed by Zod. The OpenAI Responses adapter requests high image detail and disables response storage with `store: false`. Provider-side data handling is subject to the provider's policies. The application processes uploads and responses in memory and does not log their contents.

## Workflow and API

### Manual 16PF entry

In individual mode select **ورود دستی پاسخ‌ها** to fill all 187 rows without a photo or model request. Tap the on-screen buttons or use the following defaults with a physical keyboard.

| Key | Action |
| --- | --- |
| 1, 2, 3 | Record الف, ب, ج and advance |
| 0, 4 | Mark blank or uncertain and advance |
| Right arrow, left arrow | Previous or next question in RTL order |

Open **میانبرها**, select a command and press a single letter, digit or arrow key. You can also tap the Persian or English on-screen keyboard. If the key is taken, choose a different key or swap the two commands. Escape cancels a pending capture. Save to apply the layout to this browser profile, or close to discard changes.

Persian, Arabic and Latin digits work interchangeably. Commands are active only during manual entry, outside input fields. Type a question number in the jump field and press Enter to move directly to it.

The individual draft stores the cursor, answers and explicit blanks on this device. Unvisited rows count as blank in exports. Use **اولین سؤال ثبت‌نشده** to find them. Choose **مشخصات و گزارش** to enter personal details, review answers and request the PDF. Manual entry works in the installed app offline. PDF generation requires the server. On a shared device clear the result when finished. Shortcut preferences remain available for the next sheet.

### Image extraction

Choose a file, use the mobile camera, or drop a single image. The preview stays local until the read button is pressed. Review the summary, warnings and status filters. Choose an option, blank or uncertain directly in each question row. The summary, filters and JSON exports reflect the corrections. The browser saves the latest individual and paired reviews (answers, coverage warnings, and editable profiles) in localStorage and syncs open tabs on the same origin. Use the clear-result action to remove the saved review. The uploaded photo stays out of browser storage. Copy or download exports every returned question in UTF-8 JSON. Clipboard access requires localhost or HTTPS and browser permission.

Send one multipart field named `file` to `POST /api/extract`. The server decodes JPEG, PNG or WebP, enforces a 12 MiB file limit and a 50-megapixel decode limit, applies EXIF orientation, and limits the longest edge to 3600 pixels without enlarging. Model calls use the configured deadline. Set any upstream reverse proxy read timeout above this deadline. API errors contain a Persian `error` message.

The UI requests `Accept: application/x-ndjson` on the same endpoint. Each UTF-8 line is a JSON event. The client starts at upload, then receives progress stages `prepare`, `send`, `receive` (with the running count of complete rows), and `validate`. Ignore heartbeat events. Only a terminal `result` contains the validated data. A terminal `error` carries a logical status and message since HTTP headers may already have been sent. A closed connection without a terminal event is a failure. Disable response buffering on upstream proxies. Clients without the streaming header retain the single JSON response.

The UI sends `X-Report-Profile: 1` to request editable title, given name, family name, age, education and occupation. These fields and the PDF inclusion checkbox are stored alongside each sheet in localStorage. They are excluded from JSON exports. Anyone using the same browser profile can reopen them. Clear both individual and paired reviews on shared devices. Only explicitly selected extra details accompany the name in the PDF. Without this header the extraction endpoint returns answers and warnings only.

The extraction rules live in `src/prompt.ts`. Values 1, 2 and 3 represent Alef, Beh and Jim respectively. Blank and uncertain rows carry null. The server rejects duplicate numbers and incompatible status/value pairs, and sorts the validated rows by their printed question number. Coverage warnings accompany partial sheets.

## Cattell results

After extraction or restoring a saved review, choose **نتایج** (Results) to score the current answers locally. All questions in the sheet participate regardless of the active review filter. Edits take effect when the report opens. The JSON export retains its original answers-and-warnings format.

The scoring key and Persian factor order come from the public [legacy application's source map](https://cattle-rxpkbxutvs.now.sh/static/js/app.6bcccec501abe5e71429.js.map), specifically the Vuex question, category and Iranian norm tables, mutations and getters. The recovered key assigns each of 187 printed question numbers to one of 16 primary factors or the three-item V validity scale. Each option has its own point value. The report sums the keyed points per scale, then looks up the first inclusive interval in that scale’s norm table. The legacy “Questions” column held the maximum raw score; the report labels this separately from actual question coverage. The interval ceiling is the upper raw-score bound of the matching norm row.

Only numeric, inclusive norm intervals participate in lookup. For raw zero on B, G and V the numeric intervals specify balance 1; the deployed scorer incorrectly returned 10, 9 and 8 by comparing null endpoints as zero. All other raw scores retain their legacy balance. The legacy UI supplied Alef for every unentered item. The reader instead withholds the raw score and balance for any scale with a missing, blank or uncertain item, and lists the pending question numbers. The tables reproduce this particular deployment's scoring and norms; their underlying clinical validation was not documented in the recovered code.

The report charts show the 16 primary factors as a radial profile, a score-band distribution and a descending bar chart. The validity scale stays in the detailed table. Scales without a balance are counted separately from the numerical bands. Charts respect reduced-motion preferences. The dashboard follows the system color scheme until the user chooses a theme, then saves that choice locally and shares it across tabs.

## Second-pass review

By default, the server checks near-complete 187-question 16PF sheets for the five-block printed grid. It measures the rules and ink inside each cell on the normalized page. Crops, other layouts, strongly tilted images or unrecognized grids keep the first reading. No fixed pixel positions or answer keys are used.

When a matching sheet has ambiguous, dense or competing marks, the same provider receives one additional image containing up to 32 selected rows, their printed numbers and block headers. The second call uses the original request deadline and receives no first-pass predictions. An explicit cancellation can override a conflicting option when the grid also shows competing marks. Unresolved conflicts are marked uncertain. A failed second call leaves a warning and flags competing marks for manual review. Set `OCR_SECOND_PASS=false` to disable the extra call. Stream clients may receive a `review` stage between `receive` and `validate` with the number of selected rows.

## Evaluate OCR against a reviewed sheet

Compare complete JSON exports using printed question numbers. Each reference row must match both its status and its value. Missing rows count as mismatches, and unexpected rows are reported separately. The report includes exact matches by status and Cattell factor changes. Use an independently verified human reference to measure accuracy; a visually transcribed model reference measures agreement.

```sh
bun scripts/evaluate-ocr.ts reference.json full.json blocks.json
```

## Verification

```sh
bun run typecheck
bun run test
bun test tests/review.test.ts
bunx playwright install chromium
bun run test:e2e
```

Set CHROMIUM_PATH to use an existing Chromium executable. Browser tests run a local test-only server with simulated inference at mobile and desktop widths. They cover preview, explicit submission, retry, filtering, clipboard and download. API checks cover image formats, orientation, corrupt or oversized files, ambiguous and empty answers, duplicate rows and invalid model values.

The regression fixture in `tests/fixtures/rows-1-5.png` contains only the first five rows and their column labels from the second supplied sample. Visual inspection places question 5's tick in the Jim column (3). With OPENAI_API_KEY configured, the API suite sends this crop to the configured model and checks that result. Without a key, the live test is skipped. The mock data is confined to tests.

## Install the web app

Serve the app over HTTPS at `https://cattle.usestrict.dev`. Loopback addresses also support service workers for local development. Use **نصب برنامه** in the header or mobile menu. On iPhone or iPad, open the site in Safari and use **Share → Add to Home Screen**. The first online visit installs a revisioned copy of the interface, Persian font, local icons and scoring/chart code.

After the service worker finishes installing, reopen the app offline to review and edit the last saved sheet, open its factor charts, or export the full JSON. A new extraction needs network access. The worker only caches allowlisted public interface files. Uploaded images and API traffic bypass its cache. The existing browser review uses localStorage and can be removed with **پاک کردن نتیجه**.

Once the service worker has cached the complete new shell, a toast offers **به‌روزرسانی** to reload the current tab or **بعداً** to continue reviewing. The page and worker share a build revision, so if another tab activates an update, an older tab can still offer to reload while preserving its selected photo until confirmed. The app checks for updates when it returns to the foreground, reconnects, and once an hour while visible. Closing all app tabs lets a waiting version activate automatically.

## Android Trusted Web Activity

The Android launcher uses Android Browser Helper and opens `https://cattle.usestrict.dev/`. The application ID is `dev.usestrict.cattle`. The app supports Android 7.0 (API 24) and later. The same deployed web interface supplies offline review after the first successful online load.

Install a JDK compatible with the bundled Gradle 9.3.1 wrapper (tested with JDK 25), Android SDK Platform 36 and Build Tools 36.0.0. Set `ANDROID_HOME` to the SDK root. The release build uses R8 and resource shrinking.

```sh
cd android
./gradlew :app:assembleRelease :app:bundleRelease
```

The signed outputs on the original build machine are `app/build/outputs/apk/release/app-release.apk` for direct installation and `app/build/outputs/bundle/release/app-release.aab` for Play Console. The local signing identity is in `~/.local/share/cattle-twa/release.p12`. Its sibling `release.properties` supplies the absolute `storeFile`, `keyAlias`, `storePassword` and `keyPassword`. Back up both files in secure private storage so future APK updates retain this identity. On another build machine, restore the pair, update the absolute keystore path, and point `CATTLE_SIGNING_PROPERTIES` at that properties file. Without release credentials Gradle produces unsigned release artifacts.

The server publishes the release certificate's public SHA-256 fingerprint in `/.well-known/assetlinks.json`. Both sides of the association use the same origin and package ID. After deploying, check that the HTTPS URL serves JSON with status 200 directly, then install the signed APK and launch it on an Android device with a TWA-capable browser. Successful verification opens the app without a browser URL bar. If Google Play signs delivered APKs with a different certificate, add its **app signing certificate** SHA-256 fingerprint from Play Console to `web/pwa/assetlinks.json`, keep the direct-install fingerprint for sideloads, then rebuild and deploy the web app.

```sh
curl -fsS https://cattle.usestrict.dev/.well-known/assetlinks.json
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --print-certs android/app/build/outputs/apk/release/app-release.apk
```

## Docker deployment

With Docker Compose and a configured local `.env`, run:

```sh
docker compose up -d --build
docker compose logs app
```

Open http://127.0.0.1:3000 or use the host port set by `PORT`. Compose publishes on loopback by default. To make the dashboard available on a LAN, set `PUBLISH_IP` to the host's LAN address. Place public deployments behind an authenticated HTTPS reverse proxy because extraction calls consume the configured provider account's quota.

Startup logs show the package version, Bun version, listening socket, dashboard URL, extraction endpoint and interface addresses visible to the process. Inside Docker these addresses describe the container. Run `docker compose port app 3000` to see the host mapping. Logs use plain text when redirected or when `NO_COLOR` is set.

The multi-stage build bundles server dependencies into one JavaScript file and copies it with the compiled UI into a version-pinned distroless runtime. Only allowlisted build inputs enter the build context. Compose runs the app with a read-only root filesystem, a non-root UID, dropped capabilities, rotated logs and a 1 GiB memory limit. Credentials are supplied at runtime. The lightweight `GET /healthz` endpoint reports service availability without calling the model.

`MAX_CONCURRENT_EXTRACTIONS` defaults to 2 per process. Requests above the limit receive HTTP 503 with a Retry-After header before the multipart body is parsed. Tune concurrency and container memory together for your image sizes and available RAM.

Each extraction request writes two JSON lines to stdout, on arrival and completion. Both include a timestamp, request ID, HTTP method, route and client IP. Completion includes HTTP status and elapsed milliseconds. The IP defaults to the socket peer. Behind a reverse proxy, configure the proxy to overwrite X-Real-IP with the verified client address and list the proxy's exact socket peer IP in TRUSTED_PROXY_IPS (comma-separated). Leave this setting empty for direct connections. Request bodies, filenames and query strings are excluded from access logs.
