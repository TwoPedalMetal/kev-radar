// Worked example: race any async call against our own deadline (25 s for Netlify functions).
export function withDeadline(promiseFactory, ms, label = "call") {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`${label} took longer than ${ms / 1000} s`));
    }, ms);
  });
  return Promise.race([promiseFactory(controller.signal), timeout]).finally(() => clearTimeout(timer));
}
