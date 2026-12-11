#!/usr/bin/env node
// Harness SPI v0.2 exec wire handler providing `context-provider@1` (`collect`, `spi.ping`).

import fs from 'node:fs';
import {
  CREW_CONTEXT_PROVIDER_ID,
  handleCrewSpiRequest,
  type CrewSpiWireRequest,
} from '../lib/runtime/spi-provider.mts';
import { HARNESS_SPI_VERSION } from '../lib/runtime/spi-port.mts';

function writeEnvelope(payload: unknown): void {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function main(): void {
  const raw = fs.readFileSync(0, 'utf8').trim();
  let req: CrewSpiWireRequest;
  try {
    const parsed: unknown = JSON.parse(raw || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Wire request must be a JSON object');
    }
    req = parsed as CrewSpiWireRequest;
  } catch (err) {
    writeEnvelope({
      spi: HARNESS_SPI_VERSION,
      id: 'req',
      provider: CREW_CONTEXT_PROVIDER_ID,
      ok: false,
      error: {
        code: 'INVALID_REQUEST',
        message: err instanceof Error ? err.message : String(err),
        retryable: false,
      },
    });
    return;
  }

  writeEnvelope(handleCrewSpiRequest(req));
}

main();
