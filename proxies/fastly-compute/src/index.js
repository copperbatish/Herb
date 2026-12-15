/// <reference types="@fastly/js-compute" />
// Herb front door for Fastly Compute (*.edgecompute.app).
// Forwards HTTP + WebSocket upgrades straight to the Oracle VM backend ("herb_vm" in fastly.toml).

addEventListener("fetch", (event) => event.respondWith(handle(event.request)));

async function handle(req) {
  const url = new URL(req.url);
  const headers = new Headers(req.headers);
  headers.set("host", "129-158-194-64.nip.io");
  headers.set("x-forwarded-host", url.host);
  headers.set("x-forwarded-proto", "https");

  const upstream = new Request(req, { headers });
  const res = await fetch(upstream, { backend: "herb_vm" });

  // Keep redirects on the Fastly domain so school Wi-Fi never sees the raw VM host.
  const loc = res.headers.get("location");
  if (loc && loc.startsWith("https://129-158-194-64.nip.io")) {
    const outHeaders = new Headers(res.headers);
    outHeaders.set("location", url.origin + loc.slice("https://129-158-194-64.nip.io".length));
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: outHeaders });
  }
  return res;
}
