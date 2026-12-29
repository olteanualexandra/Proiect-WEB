const crypto = require('node:crypto');

// Integrare externa (cerinta 7 din specificatia generala): un SIMULATOR local de scanare
// antivirus, cu contract clar si scenarii deterministe de eroare. Politica de apel
// reia ideea din Seminar 3 (fetchWithPolicy): timeout, retry doar pentru erori
// temporare, backoff exponential, un AbortController nou la fiecare incercare.
//
// Contract: engine.scan(content, { signal }) -> { infected: boolean, signature?: string }
//   * poate arunca ScanUnavailableError (temporar, se reincearca)
//   * poate arunca ScanRejectedError (permanent, NU se reincearca)
//
// Marcatori in continut (doar pentru demo/teste):
//   EICAR                -> infected
//   [[scan:timeout]]     -> motorul nu raspunde niciodata (timeout la fiecare incercare)
//   [[scan:flaky]]       -> 503 la primele doua incercari, apoi clean
//   [[scan:down]]        -> 503 la fiecare incercare
//   [[scan:reject]]      -> eroare permanenta (fisier respins de motor)

class ScanUnavailableError extends Error {
  constructor(message = 'Serviciul de scanare este indisponibil') {
    super(message);
    this.name = 'ScanUnavailableError';
    this.retryable = true;
  }
}

class ScanRejectedError extends Error {
  constructor(message = 'Fisier respins de motorul de scanare') {
    super(message);
    this.name = 'ScanRejectedError';
    this.retryable = false;
  }
}

class ScanTimeoutError extends Error {
  constructor() {
    super('Scanarea a depasit timpul permis');
    this.name = 'ScanTimeoutError';
    this.retryable = true;
  }
}

function createSimulatedEngine() {
  const flakyAttempts = new Map();

  return async function simulatedEngine(content, { signal }) {
    if (content.includes('[[scan:timeout]]')) {
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }
    if (content.includes('[[scan:reject]]')) {
      throw new ScanRejectedError();
    }
    if (content.includes('[[scan:down]]')) {
      throw new ScanUnavailableError();
    }
    if (content.includes('[[scan:flaky]]')) {
      const key = crypto.createHash('sha256').update(content).digest('hex');
      const count = (flakyAttempts.get(key) || 0) + 1;
      flakyAttempts.set(key, count);
      if (count <= 2) throw new ScanUnavailableError();
    }
    if (content.includes('EICAR')) {
      return { infected: true, signature: 'EICAR-Test-File' };
    }
    return { infected: false };
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createScanner({
  engine = createSimulatedEngine(),
  timeoutMs = 500,
  retries = 2,
  backoffMs = 25
} = {}) {
  async function singleAttempt(content) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new ScanTimeoutError()), timeoutMs);
    try {
      return await engine(content, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    // Intoarce intotdeauna un rezultat (nu arunca): clean | infected | failed.
    async scan(content) {
      let attempt = 0;
      let lastError;

      while (attempt <= retries) {
        attempt += 1;
        try {
          const result = await singleAttempt(content);
          return {
            status: result.infected ? 'infected' : 'clean',
            attempts: attempt,
            signature: result.signature || null
          };
        } catch (error) {
          lastError = error;
          if (!error.retryable || attempt > retries) break;
          await sleep(backoffMs * 2 ** (attempt - 1));
        }
      }

      return { status: 'failed', attempts: attempt, signature: null, reason: lastError?.message };
    }
  };
}

module.exports = {
  createScanner,
  createSimulatedEngine,
  ScanUnavailableError,
  ScanRejectedError,
  ScanTimeoutError
};
