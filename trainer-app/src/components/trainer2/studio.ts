export const studioEnabled = process.env.NEXT_PUBLIC_TRAINER_STUDIO === '1';

// Build-time opt-in. The released Studio logger stays the default.
export const pilotLogger = studioEnabled && process.env.NEXT_PUBLIC_TRAINER_PILOT_LOGGER === '1';
