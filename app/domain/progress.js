// Turns raw progress events into what the action bar shows. No DOM.

/** Seconds left at the pace so far, or null while there is too little to go on. */
export function secondsLeft(elapsedMs, fraction) {
  if (elapsedMs < 2000 || fraction <= 0.02 || fraction >= 1) return null;
  return Math.max(1, Math.round((elapsedMs / fraction) * (1 - fraction) / 1000));
}

/** Share of a synthesis that is finished once `step` of `chunk` has started. */
export function synthesisFraction({ chunk, chunks, step, steps }) {
  return (chunk + (step - 1) / steps) / chunks;
}

/**
 * @param model { status: 'checking'|'absent'|'ready', savedBytes, totalBytes }
 * @param job   null, or { phase: 'download'|'prepare'|'generate', fraction,
 *              startedAt, startFraction }
 * @returns which button label and progress to show
 */
export function describeAction(model, job, now) {
  if (job) {
    const start = job.startFraction ?? 0;
    const done = job.fraction ?? 0;
    // Only what this run fetched counts towards the pace, not resumed bytes.
    const pace = start < 1 ? (done - start) / (1 - start) : 1;
    return {
      kind: job.phase,
      busy: true,
      fraction: job.phase === 'prepare' ? null : done,
      secondsLeft: job.phase === 'prepare' ? null : secondsLeft(now - job.startedAt, pace)
    };
  }
  if (model.status === 'absent') {
    return {
      kind: model.savedBytes > 0 ? 'resume' : 'absent',
      busy: false,
      fraction: model.savedBytes > 0 ? model.savedBytes / model.totalBytes : null,
      secondsLeft: null
    };
  }
  return { kind: model.status, busy: false, fraction: null, secondsLeft: null };
}
