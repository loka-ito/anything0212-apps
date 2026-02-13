export function fireAndForgetKickProcessManualRegisterRun({ request, runId }) {
  try {
    setTimeout(() => {
      void import("@/app/api/cron/process-manual-register-run/route.js")
        .then((mod) =>
          mod.processManualRegisterRunInternal({
            request,
            runId,
          }),
        )
        .catch((e) => {
          console.error("manual_register: initial process kick failed", e);
        });
    }, 0);
  } catch (e) {
    console.error("manual_register: process kick setup failed", e);
  }
}
