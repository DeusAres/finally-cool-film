// Raw decode off the main thread (module worker, one per decode, started by raw.js decodeInWorker; see there).
// Protocol: in { buf: the file's bytes (transferred), opt: { maxLongSide, rot, thumbs, means, inParts } }.
//   out, preview (!inParts): { r } (raw.js previewOf the decode, its pixel arrays transferred);
//   out, export (inParts): { head } (the same without pixels), then one { strip, y0 } (half floats, transferred) per message: null,
//   or the last strip's buffer back (transferred), written again;
//   or { error } at any point. A multi-second decode no longer freezes the page; main terminates the worker when it is done.

import { decodeRaw, rawStrip, stripsOf, previewOf } from './raw.js';

const fail = (e) => self.postMessage({ error: String(e?.message || e) || 'errore di decodifica' });

self.onmessage = async ({ data: { buf, opt } }) => {
  try {
    const r = await decodeRaw(buf, opt);
    if (!opt.inParts) {
      const p = previewOf(r, opt.thumbs, opt.means), thumbs = [...p.thumbs, ...p.means].flatMap((t) => Object.values(t).map(({ rgb }) => rgb.buffer));
      self.postMessage({ r: p }, [p.view.buffer, p.frame.buffer, ...thumbs]);
      return;
    }
    const strips = stripsOf(r);
    self.onmessage = ({ data: back }) => {   // the next strip (main uploaded the previous one)
      try {
        const [y0, n] = strips.next().value, strip = rawStrip(r, y0, n, back ? new Uint16Array(back, 0, r.w * n * 4) : undefined);
        self.postMessage({ strip, y0 }, [strip.buffer]);
      } catch (e) { fail(e); }
    };
    self.postMessage({ head: { ...r, rgb: null, rect: null } });
  } catch (e) { fail(e); }
};
// Anything else that goes wrong here must answer too: an error in a worker never reaches main by itself, and main (an
// export, every button disabled) would wait for ever. A message that cannot be read (the file's bytes under memory pressure)
// included.
self.onmessageerror = () => fail('messaggio non leggibile dal worker');
self.addEventListener('unhandledrejection', (e) => fail(e.reason));
