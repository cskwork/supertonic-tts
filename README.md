# Supertonic TTS: web app and CLI

A text-to-speech project built on
[Supertonic 3](https://github.com/supertone-inc/supertonic). Two ways to use it:

- **Web app.** 31 speech languages, six preset voices with one-tap preview,
  paste-or-open input (`.txt` / `.docx`), and a list of everything you
  generated with WAV download. Runs in your browser on WebGPU or WebAssembly.
- **CLI.** `supertonic-tts "hello"` from any terminal on macOS, Windows, or
  Linux. [Install it from this repository](#cli). Native ONNX runtime, no GPU
  required.

App code is MIT, the voice model is OpenRAIL-M: see [License](#license).

No accounts, no API keys, no cloud round-trips.

## Features

- **31 speech languages**, plus a tag for "not specified". Korean, English, and
  Japanese have sample text; the interface itself is in Korean and English
- **6 voice styles** with recorded samples that play before the model is
  downloaded
- **One model download** that starts only when you ask for it, shows real
  progress and time left, can be cancelled, and continues where it stopped
- **Long text**: split at natural pauses, with overall progress and cancel
- **Your audio** stays in the browser across reloads: play, seek on the
  waveform, save as WAV, edit again, delete with undo
- **Expressions**: insert `<laugh>`, `<breath>`, or `<sigh>` at the cursor
- **Paste or open** `.txt` (UTF-8, UTF-16, and legacy Korean or Japanese
  encodings) and `.docx`
- **WebGPU acceleration** with automatic WebAssembly fallback
- **Fully local**: text never leaves the browser

## Supported TTS options

Language tags: `en`, `ko`, `ja`, `ar`, `bg`, `cs`, `da`, `de`, `el`, `es`,
`et`, `fi`, `fr`, `hi`, `hr`, `hu`, `id`, `it`, `lt`, `lv`, `nl`, `pl`, `pt`,
`ro`, `ru`, `sk`, `sl`, `sv`, `tr`, `uk`, `vi`, and `na` (not specified). They
are defined in `app/domain/languages.js` and work in the web app and the CLI.

Korean, English, and Japanese also have sample text in `app/ui/samples.js` and
one recorded sample per voice in `app/ui/voice-samples/`. After changing a
`preview` text, record the files again with
`node scripts/make-voice-samples.mjs` (needs the local model and `ffmpeg`). In
any other language the voice preview reads the start of your own text once the
model is downloaded, and plays the recorded sample until then.

### Voice styles

You can pair any voice style with any supported TTS language tag.

| ID | Display name | Type | Style file |
| --- | --- | --- | --- |
| `F1` | Mina | Female | `voice_styles/F1.json` |
| `F2` | Sora | Female | `voice_styles/F2.json` |
| `F3` | Yuna | Female | `voice_styles/F3.json` |
| `M1` | Aiden | Male | `voice_styles/M1.json` |
| `M2` | Hiro | Male | `voice_styles/M2.json` |
| `M3` | Leo | Male | `voice_styles/M3.json` |

`F1` / Mina is the default voice. The catalog lives in `app/domain/voices.js`.

### Model/runtime options

- **TTS model family**: Supertonic 3 from `Supertone/supertonic-3`.
- **ONNX model files**: `duration_predictor.onnx`, `text_encoder.onnx`,
  `vector_estimator.onnx`, `vocoder.onnx`.
- **Runtime**: WebGPU first, then WebAssembly fallback.
- **Generation controls**: quality steps from 4 to 16, and speed from 0.7 to
  1.8.
- **Output**: mono 44.1 kHz, 16-bit PCM WAV generated locally in the browser.

## CLI

A standalone Node CLI ships in this repository. Install once and run from any
directory. Two equivalent commands are exposed: short (`supertts`) and full
(`supertonic-tts`).

The package is not on the npm registry, so install it from a clone. You need Git
and Node.js 18.3 or later. The commands are the same on Windows, macOS, and
Linux:

```bash
git clone https://github.com/cskwork/supertonic-tts
cd supertonic-tts
npm ci --omit=dev     # dependencies and the ~380 MB voice model
npm install -g .      # puts supertts on your PATH
```

Keep the folder: the installed commands run from it. To update, run `git pull`
and `npm ci --omit=dev` there. To remove, run `npm rm -g supertonic-tts` and
delete the folder.

```bash
# simplest form — positional text, auto-detects KO/JA/EN
supertts "Hello from Supertonic!"
supertts "안녕하세요"
supertts "こんにちは" --voice M1     # Aiden; names are in the table above

# explicit flags
supertts -t "Hi there" -o hi.wav --voice F2
supertts -f input.txt --lang ko -o out.wav
echo "piped text" | supertts -o piped.wav
```

`npm ci` puts the model in the `assets/` folder of the clone, and the CLI uses
it from there. If it is missing (for example after
`SKIP_ASSET_DOWNLOAD=1 npm ci`), the first synth downloads it from Hugging Face
into a user cache instead:

| Platform | Default assets directory |
| --- | --- |
| Windows | `%LOCALAPPDATA%\supertonic-tts\assets` |
| macOS   | `~/Library/Caches/supertonic-tts/assets` |
| Linux   | `$XDG_CACHE_HOME/supertonic-tts/assets` (or `~/.cache/...`) |

Override with `--assets <dir>` or the `SUPERTONIC_ASSETS` env var. Pre-fetch
without synthesizing via `supertonic-tts --download`.

### CLI flags

| Flag | Default | Description |
| --- | --- | --- |
| `-t, --text <s>` | — | inline text |
| `-f, --file <p>` | — | read text from a `.txt` file |
| `-o, --out <p>`  | `./out-<timestamp>.wav` | output WAV path |
| `-l, --lang <c>` | auto | language tag (auto-detects ko/ja/en; see `--list-langs`) |
| `-v, --voice <id>` | `F1` | voice id: `F1`–`F3`, `M1`–`M3` ([names](#voice-styles)) |
| `-s, --speed <n>` | `1.05` | 0.7 – 1.8 |
| `--steps <n>` | `8` | quality steps 4 – 16 |
| `--silence <s>` | `0.3` | inter-chunk pause (sec) |
| `--assets <dir>` | auto | override assets directory |
| `--download` | — | only fetch / verify assets |
| `--no-play` | — | don't auto-play the generated WAV |
| `--list-voices` | — | print voice catalog |
| `--list-langs` | — | print supported language tags |
| `-q, --quiet` | — | suppress progress logs |
| `-h, --help` | — | show help |

By default the generated WAV plays back immediately
(macOS `afplay`, Windows `Media.SoundPlayer`, Linux `paplay`/`aplay`/`play`/
`ffplay`). Playback blocks, so the command returns only once the audio has
finished. Pass `--no-play` for batch or scripted usage.

The CLI prints the output path on `stdout` (one line, easy to pipe). All
progress / status messages go to `stderr`.

```bash
# capture the output path without playback
OUT=$(supertts "audio test" --quiet --no-play)
echo "wrote $OUT"
```

## Web app quick start

Requires Node.js 18+ only. Model assets (~380 MB) stream directly from
Hugging Face, so you do not need `git-lfs`.

```bash
# Install + auto-download the model assets
npm install

# Start the dev server (opens http://localhost:3000)
npm run dev
```

If the asset download was interrupted, just re-run it; existing files are
skipped automatically:

```bash
npm run assets
```

## Production build

```bash
npm run build     # outputs to ./dist
npm start         # serves ./dist on http://localhost:3000
```

In production builds, the app fetches model weights from the Hugging Face CDN
(`huggingface.co/Supertone/supertonic-3`, pinned to one revision), so a
deployment does not have to ship the 380 MB of `.onnx` files. The download
starts when the visitor first converts text. It runs in 16 MB segments that are
saved in Cache Storage one by one, so a cancel, a dropped connection, or a
reload loses at most one segment. Later visits read the saved copy.

To host the model yourself, set `VITE_MODEL_BASE` at build time to a URL that
contains `onnx/` and `voice_styles/`. The server must answer HTTP range
requests, and another origin must also be allowed by the `connect-src` rules in
`app/index.html` and `vercel.json`.

## Tests

```bash
npm test          # Node's built-in test runner, no model files needed
```

## Deploying

### GitHub Pages (zero-config)

A workflow at `.github/workflows/deploy.yml` builds and publishes on every
push to `main`.

1. Push the repo to GitHub
2. In repo settings → Pages → Build and deployment → Source: **GitHub Actions**
3. Push to `main` (or trigger the workflow manually)
4. App is live at `https://<user>.github.io/<repo>/`

The workflow sets `VITE_BASE=/<repo>/` so all relative URLs resolve under
the subpath. No model files are uploaded to Pages.

### Vercel

```bash
vercel --prod
```

`vercel.json` is already configured with:

- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: credentialless` (enables faster
  multi-threaded WASM where supported)
- Long-cache headers for `/assets/*`
- `.vercelignore` excludes the local `assets/` directory from upload

### Self-hosting

`npm run build` emits a fully static `./dist` directory. Serve it with any
static host: nginx, Caddy, Cloudflare Pages, S3 + CloudFront. If you also want
multi-threaded WASM acceleration, send these response headers:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

## Project layout

```
.
├── app/                  # Vite project root (the web app)
│   ├── index.html
│   ├── main.js           # page state, connects the parts below
│   ├── helper.js         # Supertonic inference, shared with the CLI
│   ├── domain/           # rules without I/O: text, languages, voices, clips…
│   ├── engine/           # Web Worker, its client, the model download
│   ├── storage/          # IndexedDB clips, saved draft, text files
│   ├── ui/               # voice picker, clip list, DOM helpers
│   ├── i18n.js
│   └── style.css
├── bin/, cli/            # Node CLI
├── test/                 # unit tests
├── assets/               # Model weights & voice styles (downloaded)
│   ├── onnx/*.onnx
│   ├── onnx/tts.json
│   ├── onnx/unicode_indexer.json
│   └── voice_styles/*.json
├── scripts/
│   └── download-assets.mjs
├── vite.config.js
└── package.json
```

## How it works

1. The browser loads four ONNX models (duration predictor, text encoder,
   vector estimator, vocoder) and a voice style tensor.
2. Your text is preprocessed (NFKD-normalised, emoji-stripped, wrapped with
   the language tag) and converted to token IDs.
3. A short diffusion loop denoises a latent audio representation.
4. The vocoder synthesises 44.1 kHz, 16-bit PCM. The WAV file is built
   client-side and offered for playback / download.

In the browser this happens in a Web Worker, so the page stays responsive and
any step can be cancelled. Your text and the generated audio never leave the
device. Generated clips, the draft, and the model are stored in the browser; the
page footer shows how much is stored and can delete the model.

## Troubleshooting

- **The model does not load in development**: open DevTools → Network. If the
  model files (`.onnx`) 404, run `npm run assets` again.
- **WebGPU disabled**: only recent Chrome, Edge, and Safari Tech Preview
  support WebGPU. The app falls back to WebAssembly and names the one in use next
  to the model size at the bottom of the page. That is slower, but it works everywhere.
- **DOCX upload fails**: complex DOCX files with embedded objects may not
  parse cleanly. Save as plain `.txt` as a fallback.
- **Korean / Japanese sound rushed**: drop "Speed" to ~0.95.

## License

- **App code:** [MIT](LICENSE).
- **Voice model** (Supertonic 3 weights, not part of this repository):
  [OpenRAIL-M, full text](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE).

What the model license says about audio you make, in short:

- It has no clause against commercial use, and the licensor claims no rights in
  the output (section 6).
- Attachment A lists forbidden uses. Among them: impersonating someone without
  consent, and publishing generated content without saying that a machine made it.

The license text decides, not this summary.
