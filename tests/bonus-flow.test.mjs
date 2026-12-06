import {readFileSync, writeFileSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
// Laadt de worker als module, met nep Plug & Pay, nep mail en nep cache. Geen live verzoeken.
const dir = mkdtempSync(join(tmpdir(), 'bonus-')); const file = join(dir, 'w.mjs');
writeFileSync(file, readFileSync('_worker.js', 'utf8')); const worker = (await import(file)).default;
const store = new Map(); globalThis.caches = {default:{match:async r => store.get(r.url), put:async (r, v) => store.set(r.url, v)}};
let orders, mails = [];
globalThis.fetch = async (url, opt = {}) => {
  url = String(url);
  if (url.startsWith('https://api.resend.com')) { mails.push(JSON.parse(opt.body)); return new Response('{}'); }
  const m = url.match(/\/v2\/orders\/(\d+)/); if (m) return Response.json({data: orders.find(o => String(o.id) === m[1])});
  if (url.includes('/v2/orders?')) { const q = new URL(url).searchParams; assert.equal(q.get('mode'), 'live'); assert.equal(q.get('product_id'), '11,22');
    return Response.json({data: orders.filter(o => o.mode === 'live' && o.payment.status === 'paid')}); }
  throw new Error('onverwacht verzoek ' + url);
};
const env = {PP_API_TOKEN:'x', PP_WEBHOOK_TOKEN:'hook', BONUS_SECRET:'geheim', BONUS_PRODUCT_IDS:'11,22', BONUS_LIMIT:'2', RESEND_API_KEY:'r', BONUS_NOTIFY:'dries@example.com'};
const mk = (id, extra = {}) => ({id, mode:'live', is_first:true, billing:{contact:{email:`k${id}@example.com`, firstname:'Klant'+id, lastname:'Test'}}, items:[{product_id:11, label:'Combifit Community'}], payment:{status:'paid'}, ...extra});
orders = [mk(1), mk(2), mk(3), mk(4, {mode:'test'})];
const run = async (path, init) => { const w = []; const r = await worker.fetch(new Request('https://online.jjscombifitdriel.nl' + path, init), env, {waitUntil:p => w.push(p)}); await Promise.all(w); return r; };
const hook = id => run('/api/plugandpay?token=hook', {method:'POST', body: JSON.stringify({trigger_type:'order_paid', triggerable_type:'order', triggerable_id:id})});
assert.equal((await run('/api/plugandpay?token=fout', {method:'POST', body:'{}'})).status, 404);
assert.equal((await hook(1)).status, 200); assert.equal(mails.length, 2); assert.equal(mails[0].to[0], 'k1@example.com'); assert.match(mails[0].html, /Kies jouw bonus/); assert.deepEqual(mails[1].to, ['dries@example.com']);
await hook(1); assert.equal(mails.length, 2, 'dubbele webhook stuurt geen tweede mail');
await hook(3); assert.equal(mails.length, 2, 'deelnemer 3 valt buiten limiet 2');
await hook(4); assert.equal(mails.length, 2, 'testorder telt niet');
await hook(2); assert.equal(mails.length, 4);
const link = mails[0].html.match(/href="https:\/\/online\.jjscombifitdriel\.nl(\/bonus\?[^"]+)"/)[1].replace(/&amp;/g, '&');
assert.equal((await run('/bonus?o=1&s=fout')).status, 404);
const pageHtml = await (await run(link)).text(); assert.match(pageHtml, /Welkomstpakket/); assert.match(pageHtml, /WhatsApp/); assert.match(pageHtml, /Driel/);
const action = pageHtml.match(/action="([^"]+)"/)[1].replace(/&amp;/g, '&');
mails = []; const chosen = await run(action, {method:'POST', body:new URLSearchParams({bonus:'training-driel'})});
assert.equal(chosen.status, 200); assert.equal(mails.length, 2); assert.match(mails[0].subject, /Maandelijks trainen/); assert.equal(mails[1].to[0], 'k1@example.com');
assert.match(await (await run(link)).text(), /al gekozen/);
assert.equal((await run('/')).status, 200);
console.log('Passed: webhook-token, eerste-N telling, live-only, dubbele webhook, ondertekende bonuslink, keuze naar Dries + bevestiging klant, eenmalige keuze. Geen live verzoeken.');
