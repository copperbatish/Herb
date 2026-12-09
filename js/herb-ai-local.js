// Herb AI, on this device: runs a small Qwen model inside the browser. Module worker, so the chat stays smooth
// while the model does its thinking (and your iPad gets toasty).
//   WebGPU  -> WebLLM (js/vendor/webllm): streams the model to the GPU in pieces, so even the 1.5B fits.
//   no GPU  -> Transformers.js (js/vendor/transformers) on WASM: the 0.5B only, slower but works anywhere.
// (Why not Transformers.js on the GPU too? Its 16-bit Qwen comes out as alphabet soup, and the 1.5B blows up its memory. Tested, sadly.)
// In:  {type:'load', key, engine, ...}  {type:'chat', messages, max}  {type:'stop'}  {type:'pfetched', id, ...}
// Out: {type:'progress', pct, text}  {type:'ready'}  {type:'token', text}  {type:'done', text}  {type:'error', message, oom}  {type:'pfetch', id, url}  {type:'route'}
const VENDOR = new URL('./vendor/', self.location).href;
let mlc = null, tf = null, eng = null, gen = null, loaded = '', stopper = null, busyEngine = '', halt = false;
const HALT = new Error('herb-stop');   // thrown out of the token callback: the bluntest, most reliable brake there is

// ---- model files: straight from Hugging Face, or through Herb's proxy when the network blocks it ----
// Herb's proxy library lives on the page, so the page does the proxied download and hands us the bytes.
const realFetch = self.fetch.bind(self);
const HF = /^https:\/\/([a-z0-9-]+\.)?(huggingface\.co|hf\.co)\//i;
let useProxy = false, pid = 0; const pend = new Map();
function viaPage(url) { return new Promise((ok, no) => { const id = ++pid; pend.set(id, { ok, no }); postMessage({ type: 'pfetch', id, url }); }); }
self.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  if (!HF.test(url)) return realFetch(input, init);
  if (!useProxy) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 12000);   // school Wi-Fi tends to just... hang. 12 s is plenty of patience
    try { const r = await realFetch(url, { signal: ac.signal }); clearTimeout(t); if (r.ok || r.status === 404) return r; } catch (e) { clearTimeout(t); }
    useProxy = true; postMessage({ type: 'route' });
  }
  return viaPage(url);
};

async function unload() {
  try { if (eng) await eng.unload(); } catch (e) {} try { if (gen) await gen.dispose(); } catch (e) {}
  eng = gen = null; loaded = '';
}

async function load(m) {
  if (loaded === m.key && (eng || gen)) return postMessage({ type: 'ready' });
  await unload();
  if (m.engine === 'webllm') {
    mlc = mlc || await import(VENDOR + 'webllm/web-llm.js');
    const cfg = { cacheBackend: 'indexeddb',   // the Cache API one downloads behind our back (no proxy fallback); IndexedDB goes through fetch
      model_list: [{ model: 'https://huggingface.co/mlc-ai/' + m.mlc, model_id: m.mlc, model_lib: VENDOR + 'webllm/' + m.lib, low_resource_required: true, overrides: { context_window_size: m.ctx || 2048 } }] };
    eng = await mlc.CreateMLCEngine(m.mlc, { appConfig: cfg, initProgressCallback: (r) => postMessage({ type: 'progress', pct: Math.round((r.progress || 0) * 100), text: r.text }) }, { context_window_size: m.ctx || 2048 });
  } else {
    if (!tf) {   // Herb's own copy first; if it's missing (or the network ate it), borrow jsDelivr's
      let base = VENDOR + 'transformers/';
      try { tf = await import(base + 'transformers.min.js'); } catch (e) { base = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/'; tf = await import(base + 'transformers.min.js'); }
      tf.env.backends.onnx.wasm.wasmPaths = base; tf.env.allowLocalModels = false; tf.env.useBrowserCache = true;
    }
    const files = {};
    gen = await tf.pipeline('text-generation', m.model, { device: 'wasm', dtype: m.dtype, progress_callback: (p) => {
      if (p.status === 'progress' && p.total) files[p.file] = [p.loaded, p.total]; else if (p.status === 'done' && files[p.file]) files[p.file][0] = files[p.file][1]; else return;
      let got = 0, tot = 0; for (const k in files) { got += files[k][0]; tot += files[k][1]; }
      postMessage({ type: 'progress', pct: tot ? Math.round(got / tot * 100) : 0, text: 'Downloading ' + Math.round(got / 1e6) + ' of ' + Math.round(tot / 1e6) + ' MB' });
    } });
  }
  loaded = m.key; postMessage({ type: 'ready' });
}

async function chat({ messages, max }) {
  let text = '';
  if (eng) {
    busyEngine = 'mlc';
    const stream = await eng.chat.completions.create({ messages, stream: true, max_tokens: max || 1024, temperature: 0.7, top_p: 0.9 });
    for await (const c of stream) { const t = (c.choices[0] && c.choices[0].delta && c.choices[0].delta.content) || ''; if (t) { text += t; postMessage({ type: 'token', text: t }); } }
  } else if (gen) {
    busyEngine = 'tf'; halt = false; stopper = new tf.InterruptableStoppingCriteria();   // its interrupt() alone gets politely ignored in v4, hence `halt`
    const streamer = new tf.TextStreamer(gen.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: (t) => { if (halt) throw HALT; text += t; postMessage({ type: 'token', text: t }); } });
    try { await gen(messages, { max_new_tokens: max || 1024, do_sample: true, temperature: 0.7, top_p: 0.9, repetition_penalty: 1.1, streamer, stopping_criteria: stopper }); }
    catch (e) { if (e !== HALT && !halt) throw e; }
  } else throw new Error('The model isn’t loaded yet.');
  stopper = null; busyEngine = ''; postMessage({ type: 'done', text });
}

self.onmessage = async (e) => {
  const m = e.data || {};
  if (m.type === 'pfetched') { const w = pend.get(m.id); if (!w) return; pend.delete(m.id); return m.error ? w.no(new Error(m.error)) : w.ok(new Response(m.body, { status: m.status, headers: m.headers })); }
  if (m.type === 'stop') { if (busyEngine === 'mlc' && eng) eng.interruptGenerate(); if (busyEngine === 'tf') halt = true; if (stopper) stopper.interrupt(); return; }
  try {
    if (m.type === 'load') await load(m);
    else if (m.type === 'chat') await chat(m);
  } catch (err) {
    busyEngine = ''; stopper = null;
    const s = String((err && (err.message || err)) || err);
    postMessage({ type: 'error', message: s, oom: /out of memory|allocation failed|memory access out of bounds|Array buffer|failed to allocate|Aborted\(|device (was )?lost|exceeds.*(limit|memory)|maxBufferSize|maxStorageBufferBindingSize/i.test(s) });
  }
};
