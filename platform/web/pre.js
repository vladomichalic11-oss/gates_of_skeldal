// Runs in the main thread and in every worker thread. In workers it forwards
// uncaught errors (with stack and wasm function names) to the page, so the
// player sees what went wrong.
if (typeof ENVIRONMENT_IS_PTHREAD !== 'undefined' && ENVIRONMENT_IS_PTHREAD) {
  self.addEventListener('error', function (e) {
    var text = String((e.error && e.error.stack) || e.message || e);
    try {
      postMessage({ cmd: 'callHandler', handler: 'onWorkerCrash', args: [text] });
    } catch (x) { /* ignore */ }
  });
}
