// All distances are meters and all gameplay timing uses simulation seconds.
export const ROAD_WIDTH = 8;
export const ROAD_HALF_WIDTH = ROAD_WIDTH / 2;
export const ROAD_Y = 0.12;
export const CAR_Y = ROAD_Y;
export const WHEEL_HALF_TRACK = 0.72;
export const WHEEL_HALF_BASE = 1.02;
export const INITIAL_SPEED = 14;
export const PACE_MILESTONES = [
  { seconds: 0, speed: INITIAL_SPEED },
  { seconds: 15, speed: 74 / 3.6 },
  { seconds: 60, speed: 98 / 3.6 },
  { seconds: 82, speed: 115 / 3.6 },
] as const;
// After 82 seconds, add 0.5 km/h per second initially. The rate halves
// over the next two minutes, but speed keeps growing without a ceiling.
export const PACE_TAIL_ACCELERATION = 0.5 / 3.6;
export const PACE_TAIL_DECAY_SECONDS = 120;
export const AUDIO_REFERENCE_SPEED = 32;
export const FIXED_DT = 1 / 60;
export const MAX_SUBSTEPS = 5;
export const ARC_CONTROL_LEAD = 6;
export const ARC_CONTROL_EXIT = 10;
export const SEGMENT_BUFFER_AHEAD = 16;
export const SEGMENT_CULL_BEHIND = 3;
// Anchor-only forces. The road never changes the car's position or heading.
export const SLING_RADIAL_DAMPING = 3;
export const SLING_INITIAL_GRIP = 0.65;
export const SLING_MAX_TURN_RATE = 2.2;
export const SLING_MAX_ACCELERATION = 72;
// Preserve the existing minimum turning radius above the former pace ceiling.
export const SLING_REFERENCE_SPEED = 32;
export const TENSION_RISE_RATE = 5.6;
export const TENSION_DROP_RATE = 4.8;
export const SCORE_PERFECT = 200;
export const SCORE_GOOD = 100;
export const SCORE_WEAK = 60;
export const SCORE_PER_METER = 1;
export const RELEASE_WINDOW_START = 0.8;
export const RELEASE_WINDOW_TAIL = 0.18;
export const RECOVERY_COAST_SECONDS = 0.15;
export const CHARGE_TENSION = 0.65;
export const CHARGE_SECONDS = 0.35;
export const RELEASE_KICK_MIN_LEAD_SECONDS = 0.08;
export const RELEASE_KICK_SECONDS = 0.26;
export const RELEASE_KICK_TAPER_SECONDS = 0.14;
export const RELEASE_KICK_MIN_RATIO = 0.07;
export const RELEASE_KICK_MAX_RATIO = 0.12;
export const BURST_SECONDS = 0.68;
export const BURST_SPEED_RATIO = 0.16;
export const CENTERED_BURST_EXTRA_SECONDS = 0.16;
export const CENTERED_BURST_EXTRA_SPEED = 0.05;
export const CENTERED_CARRY_PRECISION = 0.75;
export const ORDINARY_CARRY_MAX_SECONDS = 1.55;
export const CENTERED_CARRY_CATCH_SECONDS = 0.12;
export const CENTERED_RECOVERY_MIN_PRECISION = 0.50;
export const CENTERED_RECOVERY_EXTRA_SECONDS = 0.357;
export const RECOVERY_BURST_EXTRA_SECONDS = 0.14;
export const COMEBACK_BURST_MIN_POWER = 0.8;
export const COMEBACK_BURST_EXTRA_SECONDS = 0.12;
export const COMEBACK_CARRY_CATCH_SECONDS = 0.18;
export const OVERDRIVE_SECONDS = 1.15;
export const OVERDRIVE_SPEED_RATIO = 0.26;
export const OVERDRIVE_CHAIN = 3;
export const OVERDRIVE_STREAK_POINTS = 900;
export const OVERDRIVE_EXTENSION_PRECISION = 0.75;
export const OPENING_OVERDRIVE_MAX_SECONDS = 1.52;
export const OPENING_OVERDRIVE_CATCH_SECONDS = .15;
export const OPENING_EXTENSION_CATCH_SECONDS = .20;
export const LINKED_BURST_SECONDS = 0.85;
export const LINKED_RECOVERY_BURST_SECONDS = 1.3;
export const LINKED_BURST_SPEED_RATIO = 0.22;
export const LINK_CATCH_TAPER_SECONDS = 0.30;
export const BURST_TAPER_SECONDS = 0.25;
export const LINKED_LAUNCH_SCORE = 75;
export const TRIPLE_LINK_SCORE = 150;
export const TRIPLE_LINK_MAX_BURST_SECONDS = 2.15;
export const TRIPLE_LINK_APPROACH_RESERVE_SECONDS = .6;
export const GOLD_LINE_CATCH_DISTANCE = 3;
export const GOLD_LINE_LATERAL = 1.24;
export const GOLD_LINE_HALF_WIDTH = .69;
export const GOLD_LINE_SCORE = 100;
export const GOLD_LINE_NEAR_MISS_DISTANCE = .30;
export const GOLD_LINE_EXTEND_SECONDS = .4;
export const GOLD_LINE_MAX_BURST_SECONDS = 1.6;
export const GOLD_LINE_APPROACH_RESERVE_SECONDS = .65;
export const GOLD_LINE_KICK_SECONDS = .34;
export const GOLD_LINE_KICK_RATIO = .06;
export const BURST_EXIT_ANGLE = 12 * Math.PI / 180;
export const BURST_SCORE = 50;
export const PERFECT_CENTRAL_RATIO = 0.8;
export const GOOD_CENTRAL_RATIO = 0.5;
export const PERFECT_EXIT_ANGLE = 10 * Math.PI / 180;
export const GOOD_EXIT_ANGLE = 20 * Math.PI / 180;
export const CRASH_SECONDS = 0.8;
export const RESUME_SECONDS = 1.5;
export const MIN_APPROACH_SECONDS = 0.75;
export const PALETTE = {
  sky: '#c6d5b8', grass: '#7d995a', asphalt: '#48514c', shoulder: '#bca77c',
  cream: '#fff3d5', orange: '#ed763f', cyan: '#6dd8d0', ink: '#203a35',
};

export const CAMERA_BASE_FOV_LANDSCAPE = 50;
export const CAMERA_BASE_FOV_PORTRAIT = 64;
export const CAMERA_TURN_MAX_FOV_LANDSCAPE = 60;
export const CAMERA_TURN_MAX_FOV_PORTRAIT = 74;
export const CAMERA_SAFE_NDC_X_LANDSCAPE = 0.84;
export const CAMERA_SAFE_NDC_Y_LANDSCAPE = 0.8;
export const CAMERA_SAFE_NDC_X_PORTRAIT = 0.82;
export const CAMERA_SAFE_NDC_Y_PORTRAIT = 0.68;
export const CAMERA_CAR_SAFE_NDC_X_LANDSCAPE = 0.8;
export const CAMERA_CAR_SAFE_NDC_X_PORTRAIT = 0.76;
export const CAMERA_CAR_SAFE_NDC_TOP_LANDSCAPE = 0.78;
export const CAMERA_CAR_SAFE_NDC_TOP_PORTRAIT = 0.62;
export const CAMERA_CAR_SAFE_NDC_BOTTOM_LANDSCAPE = 0.56;
export const CAMERA_CAR_SAFE_NDC_BOTTOM_PORTRAIT = 0.44;
export const CAMERA_TURN_DISTANCE_SCALE_MAX_LANDSCAPE = 1.95;
export const CAMERA_TURN_DISTANCE_SCALE_MAX_PORTRAIT = 2.35;
export const CAMERA_TURN_HEIGHT_BONUS_MAX_LANDSCAPE = 12;
export const CAMERA_TURN_HEIGHT_BONUS_MAX_PORTRAIT = 20;
export const CAMERA_HOOK_VISUAL_TOP_Y = 4.6;
export const CAMERA_TURN_LOCK_ENTER = 0.08;
export const CAMERA_TURN_LOCK_EXIT = 0.02;
export const CAMERA_TURN_LOCK_HOLD = 0.24;
