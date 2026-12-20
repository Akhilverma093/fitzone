import app from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { ensureAdminSeeded, seedPlans } from './seeds/seedDatabase.js';
import { paymentService } from './services/paymentService.js';
import { createPaymentRecoveryScheduler } from './utils/paymentRecoveryScheduler.js';

let server;
let shuttingDown = false;

const paymentRecoveryScheduler = createPaymentRecoveryScheduler({
  recoverFn: () => paymentService.recoverUnlinkedPaidPayments(),
  intervalMs: env.PAYMENT_RECOVERY_INTERVAL_MS,
});

async function startServer() {
  try {
    await connectDB();
    await seedPlans();
    await ensureAdminSeeded();

    server = app.listen(env.PORT, () => {
      console.info(
        `[FitZone API] Server running on http://localhost:${env.PORT} (${env.NODE_ENV})`
      );
      paymentRecoveryScheduler.start({ runImmediately: true });
    });
  } catch (error) {
    console.error('[FitZone API] Failed to start server:', error.message);
    process.exit(1);
  }
}

async function shutdown() {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  await paymentRecoveryScheduler.stop();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDB();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

startServer();
