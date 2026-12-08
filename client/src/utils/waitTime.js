export function formatCountdownMMSS(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Calculates estimated waiting time using:
 * Waiting Time = Remaining service time of currently serving customer + (Customers ahead * Average service duration)
 * When `estimatedWaitUntil` is provided from the backend, computes exact live remaining seconds
 * against that timestamp so refreshing or revisiting never restarts the countdown.
 */
export function calculateEstimatedWaitTime({
  avgServiceTime = 5,
  peopleAhead = 0,
  currentlyServingCalledAt = null,
  estimatedWaitUntil = null,
  serverClockOffsetMs = 0,
  now = Date.now(),
}) {
  const avg = Number(avgServiceTime) > 0 ? Number(avgServiceTime) : 5;
  const ahead = Math.max(0, Number(peopleAhead) || 0);
  const currentMs = typeof now === 'number' ? now : new Date(now).getTime();

  let remainingCurrentMinutes = 0;
  let elapsedSeconds = 0;
  let elapsedMinutes = 0;

  if (currentlyServingCalledAt) {
    const calledMs = new Date(currentlyServingCalledAt).getTime();
    const adjustedMs = currentMs + (Number(serverClockOffsetMs) || 0);
    elapsedSeconds = Math.max(0, Math.floor((adjustedMs - calledMs) / 1000));
    elapsedMinutes = Math.floor(elapsedSeconds / 60);
    remainingCurrentMinutes = Math.max(0, avg - elapsedMinutes);
  }

  let remainingSeconds = 0;
  let totalWaitMinutes = remainingCurrentMinutes + ahead * avg;

  if (estimatedWaitUntil) {
    const targetMs = new Date(estimatedWaitUntil).getTime();
    const adjustedNowMs = currentMs + (Number(serverClockOffsetMs) || 0);
    const diffMs = targetMs - adjustedNowMs;
    remainingSeconds = diffMs > 0 ? Math.ceil(diffMs / 1000) : 0;
    totalWaitMinutes = Math.ceil(remainingSeconds / 60);
  } else {
    const avgSecs = avg * 60;
    const remCurrentSecs = currentlyServingCalledAt ? Math.max(0, avgSecs - elapsedSeconds) : 0;
    remainingSeconds = remCurrentSecs + ahead * avgSecs;
  }

  const countdownText = formatCountdownMMSS(remainingSeconds);

  let displayTime = '';
  if (totalWaitMinutes === 0) {
    displayTime = ahead === 0 ? '< 1 min' : '0 min';
  } else if (totalWaitMinutes === 1) {
    displayTime = '~1 min';
  } else {
    displayTime = `~${totalWaitMinutes} mins`;
  }

  return {
    totalWaitMinutes,
    remainingCurrentMinutes,
    elapsedSeconds,
    elapsedMinutes,
    remainingSeconds,
    countdownText,
    displayTime,
  };
}
