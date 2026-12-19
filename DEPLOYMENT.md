# Deploy Luma

## Runtime

Use Node.js 22 or later. From a clean checkout, `npm start` builds both deliverables and starts the read-only server at [127.0.0.1:4173](http://127.0.0.1:4173). Set `HOST` and `PORT` for a different bind address. No environment secrets, database or writable application directory are needed by the running server. Build with `node build.cjs` before invoking `node server.cjs` directly.

## Container

```sh
docker build -t luma:local .
docker run --rm -p 127.0.0.1:4173:4173 luma:local
```

The final image runs as the Node user. It contains the server and the built web assets. The health endpoint at `/healthz` returns JSON with the revision of those assets. The service has no photo upload endpoint.

## Hosting

For a public deployment, put the service behind an HTTPS proxy on a dedicated origin. Preserve the response headers. Use the root path when forwarding to the included Node server. The built static files in **build/** can also be hosted together on a static server with the appropriate response headers. Serve the web manifest as `application/manifest+json` and the scripts as JavaScript.

- Use the policies defined in **server.cjs**. The app uses blob workers and WebAssembly. Only the separately served **camera-worker.js** needs string compilation for the vendored Emscripten bindings. Keep that exception scoped to the single worker. The Node server also sets cross-origin isolation headers.
- Keep **sw.js** revalidating on every request. Deploy the whole web build atomically. The worker caches only the release asset list. It leaves imports, exports, other origins and unknown URLs out of the cache.
- Build from a clean checkout. Never host the repository root or upload **qa-output/**. Camera tests can write derivatives of photos given to them.
- To roll back, redeploy the last passing commit as a whole. Open the site online and close all earlier tabs to activate it. Avoid clearing site data during an upgrade. It would erase the local library.

## Release checklist

1. Run `npm test`. Install development dependencies with `npm install`, then run `npm run test:pixels`.
2. Install Chromium with `npx playwright install chromium` and run `npm run test:browser`. Set `LUMA_BROWSER=chrome` to use an existing Chrome installation. The tests use a temporary profile and synthetic or bundled images only.
3. Check [Verify Luma](https://github.com/ash-heinz/luma/actions/workflows/verify.yml) on the release commit. Inspect the browser screenshots, review the local storage indicator, and test a representative file from the target camera. The standalone file and web build are available as the **luma-release** artifact after a successful editor job.
4. Smoke-test **More → Check this browser** on the final origin, import a photo, export a copy and reopen the app offline. The sample camera diagnostic exercises a synthetic DNG. It cannot guarantee support for every model.

## Privacy and persistence

Luma stores imported originals and developed previews in IndexedDB on the device. Adjustments, saved versions, metadata and custom presets use browser storage. Browser quotas, eviction, private browsing, a new origin or a different standalone file path can affect retention. Treat the library as a workspace. Keep a separate copy of the originals and finished exports. Avoid editing the same photo in multiple windows at the same time.
