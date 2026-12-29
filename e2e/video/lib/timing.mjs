// Pacing constants shared by every tutorial recording (lib/recorder.js). mux.mjs no longer
// needs any of these except BUFFER_SECONDS' effect, which it reads back from the recorded marks
// rather than recomputing — see recorder.js's note on why marks replaced arithmetic.

export const BUFFER_SECONDS = 0.8 // silence after each line's narration before the next action

// A human-like pointer move+click. WebDriver's action `duration` is interpolation *time*, not
// speed, so a move takes the same time however far the cursor travels.
export const CLICK_MOVE_MS = 500
export const CLICK_SETTLE_MS = 150 // brief hover/"deciding" pause before pressing down
export const CLICK_HOLD_MS = 70 // time between mousedown and mouseup
export const CLICK_POST_MS = 150 // brief pause after the click before moving on

// The same shape, every step held longer, for actions a viewer should watch happen.
export const SLOW_CLICK_MOVE_MS = 900
export const SLOW_CLICK_SETTLE_MS = 350
export const SLOW_CLICK_HOLD_MS = 90
export const SLOW_CLICK_POST_MS = 350

// Per character for humanType: quick enough not to drag, slow enough to read as typing.
export const TYPE_CHAR_MS = 55
