import { ROOM_CODE } from '../shared/protocol';
import { ASSETS, type Asset } from './assets.gen';

export { Room } from './room';

export interface Env {
  ROOMS: DurableObjectNamespace;
}

const decoded = new Map<Asset, Uint8Array>();

function serve(asset: Asset): Response {
  let body: string | Uint8Array = asset.body;
  if (asset.b64) {
    let bytes = decoded.get(asset);
    if (!bytes) {
      bytes = Uint8Array.from(atob(asset.body), (c) => c.charCodeAt(0));
      decoded.set(asset, bytes);
    }
    body = bytes;
  }
  return new Response(body, {
    headers: {
      'content-type': asset.type,
      'cache-control': asset.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
    },
  });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const ws = url.pathname.match(/^\/ws\/([A-Za-z]{4})$/);
    if (ws) {
      const code = ws[1].toUpperCase();
      if (!ROOM_CODE.test(code)) return new Response('Bad room code', { status: 400 });
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
    }
    if (url.pathname === '/api/health') return Response.json({ ok: true });
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

    const asset = ASSETS[url.pathname] ?? (url.pathname.includes('.') ? undefined : ASSETS['/index.html']);
    return asset ? serve(asset) : new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
