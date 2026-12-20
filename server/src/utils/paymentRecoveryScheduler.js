/**
 * Creates a non-overlapping startup + periodic sweep scheduler for recovering
 * settled Razorpay payments that are missing linked memberships.
 */
export function createPaymentRecoveryScheduler({
  recoverFn,
  intervalMs = 90000,
  logger = console,
} = {}) {
  if (typeof recoverFn !== 'function') {
    throw new Error('recoverFn is required for createPaymentRecoveryScheduler.');
  }

  let timer = null;
  let stopped = false;
  let inFlightPromise = null;

  async function runSweep(trigger = 'scheduled') {
    if (stopped) {
      return { skipped: true, reason: 'stopped' };
    }
    if (inFlightPromise) {
      return { skipped: true, reason: 'overlap' };
    }

    inFlightPromise = (async () => {
      try {
        const summary = await recoverFn();
        if (
          summary &&
          (summary.recoveredCount > 0 || summary.failedCount > 0)
        ) {
          logger.info?.('[FitZone Payment Recovery]', {
            trigger,
            scanned: summary.scanned,
            recoveredCount: summary.recoveredCount,
            failedCount: summary.failedCount,
          });
        }
        return summary;
      } catch (err) {
        logger.error?.(
          '[FitZone Payment Recovery] Sweep failed:',
          err?.message || err
        );
        return {
          scanned: 0,
          recoveredCount: 0,
          skippedCount: 0,
          failedCount: 0,
          recovered: [],
          failures: [],
          error: err?.message || 'Recovery sweep failed',
        };
      } finally {
        inFlightPromise = null;
      }
    })();

    return inFlightPromise;
  }

  function start({ runImmediately = true } = {}) {
    stopped = false;
    if (runImmediately) {
      void runSweep('startup');
    }
    if (!timer) {
      timer = setInterval(() => {
        void runSweep('interval');
      }, intervalMs);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }
    }
  }

  async function stop() {
    stopped = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (inFlightPromise) {
      await inFlightPromise.catch(() => {});
    }
  }

  return {
    start,
    stop,
    runSweep,
    isRunning: () => Boolean(inFlightPromise),
  };
}
