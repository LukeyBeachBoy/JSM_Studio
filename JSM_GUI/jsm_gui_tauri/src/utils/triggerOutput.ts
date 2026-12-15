// What a virtual gamepad trigger sends (mapper: include/TriggerOutput.h,
// LEFT_ / RIGHT_TRIGGER_ANTIDEADZONE). From the lightest touch the game gets
// at least `antiDeadzone` percent, so its own dead zone is skipped; the rest of
// the pull maps onto the rest of the travel, so the trigger stays analog. At 0
// the pull goes through untouched. Kept identical to the mapper;
// tests/trigger_output_regression.cjs checks the two.

/** The pull the mapper treats as a touch, percent (same as trigger-scaled gyro). */
export const OUTPUT_TOUCH = 1
export const MAX_ANTIDEADZONE = 95

/** Percent in, percent out. */
export function gameTriggerValue(pull: number, antiDeadzone: number): number {
  if (!Number.isFinite(pull)) return 0
  pull = Math.min(100, Math.max(0, pull))
  if (!Number.isFinite(antiDeadzone) || antiDeadzone <= 0) return pull
  if (pull < OUTPUT_TOUCH) return 0
  const start = Math.min(MAX_ANTIDEADZONE, antiDeadzone)
  return start + (100 - start) * pull / 100
}

export const antiDeadzoneKey = (target: 'left' | 'right') => (target === 'left' ? 'LEFT_TRIGGER_ANTIDEADZONE' : 'RIGHT_TRIGGER_ANTIDEADZONE')
