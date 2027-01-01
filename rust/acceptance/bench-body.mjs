import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

// Optional old release binaries: copy roco.node and roco.wasm into target/before-body
// before rebuilding the new bridge. Without them, compare the original TS adapter
// with the current adapter on the same backwards-compatible bridge.
const ref = '51f71b70a';
const frozen = process.argv.includes('--old-artifacts');
const root = process.cwd().replaceAll('\\', '/') + '/';
const rows = Array.from({ length: 100 }, (_, i) => ({
  cfgId: 10235, actorId: 6, uniqueId: i + 1, level: 42,
  height: [61, 87, 70, 0][i % 4], weight: [25320, 36280, 25320, 0][i % 4],
  voiceDb: i % 3 ? 0 : 96, mutation: 0, glassType: 0, glassValue: 0,
  pos: { x: i, y: 0, z: 0 },
}));
const info = (_, row) => row.uniqueId % 2 ? { natureId: 7, genderId: 1 } : undefined;
const expected = new Map();
for (const mode of ['native', 'wasm']) {
  for (const old of [true, false]) {
    const dir = old && frozen ? 'target/before-body' : 'rust/bridge/dist';
    if (mode === 'wasm') globalThis.__ROCO_WASM__ = readFileSync(dir + '/roco.wasm').toString('base64');
    const server = await createServer({
      configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false },
      optimizeDeps: { noDiscovery: true },
      plugins: [{
        name: 'body-frame', enforce: 'pre',
        load(id) {
          if (id.endsWith('/pcap-json-app/src/core.js')) {
            return 'export function parseWildEntities(){throw Error("unexpected parser")} export const parseSceneInfo = parseWildEntities;';
          }
          if (old && id.startsWith(root + 'src/')) {
            const path = id.slice(root.length);
            const code = execFileSync('git', ['show', ref + ':' + path], { encoding: 'utf8', maxBuffer: 3e7 });
            return path === 'src/shared/rocoRuntimeDefault.js' ? code.replace('rust/bridge/dist/roco.node', dir + '/roco.node') : code;
          }
        },
        transform(code, id) {
          if (id.endsWith('/src/shared/rustBridge.js')) return code.replace(
            'export const invoke = resolveBridge();',
            'const real = resolveBridge(); export const invoke = (op, args) => { globalThis.__frameOps?.push(op); return real(op, args); };',
          );
        },
      }],
    });
    try {
      const { decorateWildPets } = await server.ssrLoadModule('/src/pcap/wildNearby.ts');
      for (const details of [false, true]) {
        const run = () => decorateWildPets(rows, details ? info : undefined);
        globalThis.__frameOps = [];
        const result = run();
        assert.deepEqual(globalThis.__frameOps, ['evaluateRareBatch']);
        delete globalThis.__frameOps;
        if (!expected.has(details)) expected.set(details, result);
        assert.deepEqual(result, expected.get(details));
        assert.deepEqual(result.slice(0, 4).map(p => p.kinds.filter(k => k === 'big' || k === 'small')),
          [['small'], ['big'], [], []]);
        for (let i = 0; i < 15; i++) run();
        const times = Array.from({ length: 101 }, () => {
          const start = performance.now();
          run();
          return performance.now() - start;
        }).sort((a, b) => a - b);
        console.log(mode, old ? ref : 'new', details ? 'half' : 'none', times[50].toFixed(3), times[95].toFixed(3));
      }
    } finally {
      await server.close();
      delete globalThis.__frameOps;
      delete globalThis.__ROCO_WASM__;
    }
  }
}
