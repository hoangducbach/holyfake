/**
 * Runs `fn` at once on the first call, then at most once per `ms`: calls inside the window fold
 * into one trailing run. A burst of one-per-second events becomes a few renders a second.
 */
export function coalesce(fn: () => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;

  function run() {
    fn();
    timer = setTimeout(() => {
      timer = undefined;
      if (pending) {
        pending = false;
        run();
      }
    }, ms);
  }

  return {
    call() {
      if (timer === undefined) run();
      else pending = true;
    },
    cancel() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending = false;
    },
  };
}
