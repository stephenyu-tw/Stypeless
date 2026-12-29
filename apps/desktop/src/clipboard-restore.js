function createClipboardRestoreController() {
  let timer = null;
  let generation = 0;
  let snapshot = null;

  function cancel() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function begin(readSnapshot) {
    if (!timer && typeof readSnapshot === "function") {
      snapshot = readSnapshot();
    }
    cancel();
    generation += 1;
    return { generation, snapshot };
  }

  function schedule(expectedGeneration, restore, delayMs = 700) {
    cancel();
    timer = setTimeout(() => {
      timer = null;
      if (expectedGeneration !== generation) return;
      restore();
    }, delayMs);
  }

  return {
    begin,
    cancel,
    schedule,
    currentGeneration: () => generation,
    currentSnapshot: () => snapshot,
    hasPendingRestore: () => timer !== null,
  };
}

module.exports = { createClipboardRestoreController };
