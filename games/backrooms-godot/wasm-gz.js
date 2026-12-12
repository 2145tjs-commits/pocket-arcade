// The engine file is stored gzip-compressed (the host limits single files to 25 MB); unpack it after download.
// If the host already unpacked it on the way (Content-Encoding), the bytes are passed straight through.
(() => {
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    if (!/\.wasm(\?|$)/.test(url)) return realFetch(input, init);
    return realFetch(url.replace(/\.wasm(\?|$)/, '.wasm.gz$1'), init).then(async (r) => {
      if (!r.ok) return r;
      const buf = new Uint8Array(await r.arrayBuffer());
      const gz = buf[0] === 0x1f && buf[1] === 0x8b;
      const body = gz ? new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')) : buf;
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/wasm' } });
    });
  };
})();
