# soap-viewer

A standalone desktop app that scans any project directory and gives you a clear
picture of its whole SOAP surface — a lightweight, project-aware alternative to
SoapUI.

Point it at a folder and it finds:

- **WSDL / XSD files** (by extension and by content-sniffing `.xml` files),
  resolving the full `wsdl:import` / `xsd:import` / `xsd:include` graph —
  including schemas embedded in `<wsdl:types>`
- **Services → ports → operations**, with SOAP 1.1/1.2 bindings, styles,
  soapActions, messages and faults
- **Source-code references** to those services (Java/Kotlin `@WebService*`
  annotations, C# `[ServiceContract]`, generated stubs, wsdl filename literals)
- **Endpoint URLs** in config files (`.properties`, `.yml`, Spring/CXF/WCF XML,
  `.json`), tied to services where possible

And for every operation it:

- generates **SoapUI-style sample request/response XML** (optional-element
  comments, choice alternatives, enum values, occurrence bounds, recursion
  guard, WSDL rpc/document styles)
- lets you **edit and send the request** to a live endpoint (SOAP 1.1/1.2,
  WS-Security UsernameToken, extra headers, self-signed TLS toggle) and view
  the timed, pretty-printed response with fault detection

## Download & install (macOS)

Grab the latest **`soap-viewer-<version>.dmg`** (Apple Silicon / arm64) from the
[Releases page](https://github.com/KaabiMohamed/soap-reader/releases), open it,
and drag the app to `/Applications` (or `~/Applications` if you're not an admin).

> **"soap-viewer is damaged and can't be opened"?**
> The app is not notarized by Apple, so macOS quarantines it after download and
> shows this (misleading) message — the app is fine. Clear the quarantine flag
> once, then open it normally:
>
> ```bash
> xattr -dr com.apple.quarantine /Applications/soap-viewer.app
> ```
>
> Adjust the path if you put it elsewhere (e.g. `~/Downloads/soap-viewer.app`).
> No `sudo` needed as long as the app is in a folder you own. A permanent,
> warning-free fix requires signing + notarization with an Apple Developer ID.

Prefer to avoid this entirely? Run it from source (nothing gets quarantined) —
see **Development** below.

## Portable mode (no install, any OS)

There's a fully portable build that skips native apps entirely: a small local
server that scans a folder and serves the **same UI in your browser**. It runs
anywhere Node is installed (macOS, Linux, Windows) — no DMG, no Gatekeeper, no
admin.

Grab **`soap-viewer-portable.tar.gz`** from the
[Releases page](https://github.com/KaabiMohamed/soap-reader/releases), then:

```bash
tar -xzf soap-viewer-portable.tar.gz
node soap-viewer-portable/soap-viewer.mjs /path/to/project
```

It prints a `http://127.0.0.1:…` URL and opens it in your browser. Options:

```
soap-viewer [project-dir] [options]
  -p, --port <n>   Port to listen on (default: random free port)
      --host <h>   Host to bind (default: 127.0.0.1)
      --no-open    Don't open the browser automatically
```

You can also build it yourself from a clone with `npm run build:web`, then
`npm run portable -- /path/to/project`.

## Development

```bash
npm install
npm run dev          # start the app with HMR
npm test             # vitest unit tests (parser, scanner, samplegen, invoke)
npm run typecheck
```

Open a folder via the UI, or:

```bash
SOAP_VIEWER_OPEN=/path/to/project npm run dev
```

## Build (macOS)

```bash
npm run build:mac    # → dist/soap-viewer-<version>.dmg (arm64, unsigned)
```

The build is unsigned (ad-hoc). A locally built app runs directly; a
*downloaded* one is quarantined by macOS — see the quarantine note under
[Download & install](#download--install-macos). Silent, warning-free installs
require signing + notarization with an Apple Developer ID (see
`electron-builder.yml`).

## Architecture

```
src/shared    data model + typed IPC contract (main ⇄ renderer)
src/core      pure Node logic — no Electron imports, fully unit-tested
  scanner/    directory walk, file classification, source/endpoint heuristics
  parser/     WSDL 1.1 + XSD parsing on @xmldom/xmldom, import-graph resolver
  samplegen/  XSD → sample XML generator + SOAP envelope builder
  invoke/     SOAP HTTP client (undici), fault detection, pretty-printer
src/main      Electron main: window, IPC handlers, scan worker thread, settings
src/preload   contextBridge exposing the typed API
src/renderer  React UI: services/files sidebar, Overview / Types / Samples /
              Invoke / Graph / References tabs
tests/        vitest suites + WSDL/XSD fixtures
```

Scans run in a `worker_threads` worker so large projects never block the UI.
WSDL 2.0 files are detected and listed but not parsed. Remote (http)
`schemaLocation`s are shown as unresolved edges and never fetched.
