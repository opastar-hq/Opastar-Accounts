export const INITIAL_RESEND_SECONDS = 60;

/**
 * Progressive Apple-style resend timer on wrong OTP attempts:
 * - Initial send / first 3 wrong attempts: 1 minute (60s)
 * - 4th wrong attempt: 2 minutes (120s)
 * - 5th wrong attempt: 5 minutes (300s)
 * - 6th+ wrong attempt: increases by 2 minutes (120s) each time
 */
export function getWrongOtpTimerSeconds(wrongAttempts: number): number {
  if (wrongAttempts <= 3) return 60;
  if (wrongAttempts === 4) return 120;
  if (wrongAttempts === 5) return 300;
  return 300 + (wrongAttempts - 5) * 120;
}

export function formatCountdownMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
