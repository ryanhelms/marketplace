// Worker thread entrypoint executing async streaming transports off the main thread
// for synchronous callers (`resolveHub`, `pullHubRules`, `storeHubRule`, etc.) via SharedArrayBuffer + Atomics.

import { parentPort } from 'node:worker_threads';
import { ALL_STREAM_TRANSPORTS } from './providers.mjs';
import { rehydrateSnapshot } from './snapshot.mjs';

if (parentPort) {
  parentPort.on('message', async (req) => {
    const { action, locator, changeSet, previousSnapshot, currentSnapshot, env, replyPort, signalBuf } = req;
    const signal = new Int32Array(signalBuf);
    try {
      const adapter = ALL_STREAM_TRANSPORTS.find((a) => a.canHandle(locator));
      if (!adapter) {
        throw new Error(`No streaming transport adapter registered for "${locator?.transport}" (${locator?.raw})`);
      }

      if (action === 'fetch') {
        const prev = previousSnapshot ? rehydrateSnapshot(previousSnapshot) : null;
        const result = await adapter.fetchSnapshot(locator, {
          env: env || process.env,
          previousSnapshot: prev,
        });
        replyPort.postMessage({ ok: true, result });
      } else if (action === 'push') {
        if (!adapter.supportsWrite || typeof adapter.pushChanges !== 'function') {
          throw new Error(`Transport "${adapter.id}" is read-only and does not support cloneless remote writes`);
        }
        const curr = currentSnapshot ? rehydrateSnapshot(currentSnapshot) : null;
        const result = await adapter.pushChanges(locator, changeSet, {
          env: env || process.env,
          currentSnapshot: curr,
        });
        replyPort.postMessage({ ok: true, result });
      } else {
        throw new Error(`Unknown transport worker action "${action}"`);
      }
    } catch (err) {
      replyPort.postMessage({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      Atomics.store(signal, 0, 1);
      Atomics.notify(signal, 0, 1);
      replyPort.close();
    }
  });
}
