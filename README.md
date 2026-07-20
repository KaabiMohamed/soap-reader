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

The build is unsigned: on first launch, right-click the app → Open. Signing /
notarization requires an Apple Developer ID (see `electron-builder.yml`).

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
