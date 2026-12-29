function createClipboardRestoreController() {
  let timer = null;
  let generation = 0;

  function cancel() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function begin() {
    cancel();
    generation += 1;
    return generation;
  }

  function schedule(expectedGeneration, restore, delayMs = 700) {
    cancel();
    timer = setTimeout(() => {
      timer = null;
      if (expectedGeneration !== generation) return;
      restore();
    }, delayMs);
  }

  return { begin, cancel, schedule, currentGeneration: () => generation };
}

module.exports = { createClipboardRestoreController };
