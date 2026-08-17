import { describe, it, expect, beforeEach } from 'vitest';
import {
    MovingHeadController,
    MovingHeadPattern,
} from '../../src/engine/MovingHeadController';
import { ReactivityMode } from '../../src/engine/ReactivityProfiles';

describe('MovingHeadController', () => {
    let controller: MovingHeadController;

    beforeEach(() => {
        controller = new MovingHeadController();
    });

    describe('initial state', () => {
        it('starts not in sync mode', () => {
            expect(controller.isSyncMode()).toBe(false);
        });

        it('starts with sweep pattern', () => {
            expect(controller.getPattern()).toBe('sweep');
        });

        it('starts with speed 1.0', () => {
            expect(controller.getSpeed()).toBe(1.0);
        });

        it('starts with dimmer level 0.5', () => {
            expect(controller.getDimmerLevel()).toBe(0.5);
        });
    });

    describe('getState', () => {
        it('initializes state for new light ID', () => {
            const position = controller.getState('moving1', 'medium', false, 0);

            expect(position).toBeDefined();
            expect(typeof position.pan).toBe('number');
            expect(typeof position.tilt).toBe('number');
            expect(typeof position.dimmer).toBe('number');
        });

        it('returns valid pan/tilt ranges', () => {
            const position = controller.getState('moving1', 'medium', false, 0);

            expect(position.pan).toBeGreaterThanOrEqual(0);
            expect(position.pan).toBeLessThanOrEqual(255);
            expect(position.tilt).toBeGreaterThanOrEqual(0);
            expect(position.tilt).toBeLessThanOrEqual(127);
        });

        it('returns dimmer of 1.0', () => {
            const position = controller.getState('moving1', 'medium', false, 0);
            expect(position.dimmer).toBe(1.0);
        });

        it('initializes head1 and head2 with different phases', () => {
            const head1 = controller.getState('moving1', 'medium', false, 0);
            const head2 = controller.getState('moving2', 'medium', false, 0);

            // They should have different initial positions (different phases)
            const samePosition = head1.pan === head2.pan && head1.tilt === head2.tilt;
            expect(samePosition).toBe(false);
        });

        it('identifies first head correctly for different ID formats', () => {
            // All these should be treated as first head
            const moving1 = controller.getState('moving1', 'medium', false, 0);
            controller.reset();
            const movingLeft = controller.getState('moving_left', 'medium', false, 0);

            // Both should have initial phase 0 positions
            expect(moving1.pan).toBe(movingLeft.pan);
        });

        it('moves on beat in non-easy modes', () => {
            const initialPos = controller.getState('moving1', 'medium', false, 0);

            const samePos = controller.getState('moving1', 'medium', true, 2000);
            expect(samePos.pan).toBe(initialPos.pan);

            const newPos = controller.getState('moving1', 'medium', true, 10000);
            expect(newPos.pan).not.toBe(initialPos.pan);
        });

        it('moves only on time in easy mode', () => {
            const initialPos = controller.getState('moving1', 'easy', false, 0);

            // Beat should not trigger move in easy mode if not enough time
            const samePos = controller.getState('moving1', 'easy', true, 500);

            // In easy mode, beat alone shouldn't trigger if time hasn't passed
            expect(samePos).toBeDefined();
        });

        it('does not move without beat before the time-fallback threshold in medium mode', () => {
            // NOTE: previously asserted no move even at 10000ms elapsed, because only
            // easy/rave allowed time-only movement. Under the new beat-synced cadence,
            // the time path is a fallback for ALL modes (so heads don't freeze during
            // quiet/non-percussive passages), so 10000ms (> medium's 5500ms hold) would
            // now legitimately trigger a move via the time fallback even without a beat.
            // This test now checks the pre-fallback window instead, where neither the
            // beat-count gate nor the time fallback should have fired yet.
            const initialPos = controller.getState('moving1', 'medium', false, 0);

            const samePos = controller.getState('moving1', 'medium', false, 3000);

            expect(samePos.pan).toBe(initialPos.pan);
        });

        it('moves via time fallback in medium mode even with zero rising edges', () => {
            // Guards against heads freezing in silence/non-percussive passages: the
            // time path must still work even when beat detection never fires.
            const initialPos = controller.getState('moving1', 'medium', false, 0);

            const movedPos = controller.getState('moving1', 'medium', false, 6000);

            expect(movedPos.pan).not.toBe(initialPos.pan);
        });

        it('gates movement on beat count in medium mode (mhBeatsPerMove=10), isolated from the time fallback', () => {
            const initial = controller.getState('moving1', 'medium', false, 0);

            // Feed 9 rising edges 200ms apart: 1800ms elapsed total - past the 1000ms
            // MIN_MOVE_INTERVAL_MS floor, but well under the 5500ms time fallback, so
            // only the beat-count path could trigger a move here. It shouldn't yet.
            let pos = initial;
            for (let i = 1; i <= 9; i++) {
                pos = controller.getState('moving1', 'medium', true, i * 200);
            }
            expect(pos.pan).toBe(initial.pan);

            // The 10th rising edge reaches mhBeatsPerMove and should trigger the move.
            const moved = controller.getState('moving1', 'medium', true, 10 * 200);
            expect(moved.pan).not.toBe(initial.pan);
        });

        it('halves the required beat count when speed is doubled', () => {
            controller.setSpeed(2);
            const initial = controller.getState('moving1', 'medium', false, 0);

            // beatsPerMove = round(10 / 2) = 5. Feed 4 rising edges 300ms apart
            // (1200ms elapsed, still under the halved 2750ms time fallback) - not
            // enough beats yet.
            let pos = initial;
            for (let i = 1; i <= 4; i++) {
                pos = controller.getState('moving1', 'medium', true, i * 300);
            }
            expect(pos.pan).toBe(initial.pan);

            // The 5th rising edge should trigger the move.
            const moved = controller.getState('moving1', 'medium', true, 5 * 300);
            expect(moved.pan).not.toBe(initial.pan);
        });

        it('moves on time in rave mode without beat', () => {
            const initialPos = controller.getState('moving1', 'rave', false, 0);

            const newPos = controller.getState('moving1', 'rave', false, 10000);

            expect(newPos.pan).not.toBe(initialPos.pan);
        });

        it('applies siren effect when active', () => {
            const sirenEffect = { event: 'siren' as const, rateMs: 200 };

            const pos1 = controller.getState('moving1', 'medium', false, 0, sirenEffect);
            const pos2 = controller.getState('moving1', 'medium', false, 100, sirenEffect);

            // Siren causes sweeping motion, so positions should differ
            // Pan should be in the sweep range around 128
            expect(pos1.pan).toBeGreaterThan(0);
            expect(pos1.tilt).toBe(100); // Siren sets tilt to 100
        });

        it('applies rave mode tightening', () => {
            const normalPos = controller.getState('moving1', 'medium', false, 0);
            controller.reset();
            const ravePos = controller.getState('moving1', 'rave', false, 0);

            // Rave mode pulls positions toward center (128, 118)
            // The actual difference depends on initial position
            expect(ravePos).toBeDefined();
        });

        it('compresses movement range more in rave mode than medium mode', () => {
            controller.setPattern('circle');
            controller.getState('moving1', 'medium', false, 0);
            const mediumPos = controller.getState('moving1', 'medium', true, 6000);

            controller.reset();
            controller.setPattern('circle');
            controller.getState('moving1', 'rave', false, 0);
            const ravePos = controller.getState('moving1', 'rave', true, 6000);

            const mediumExcursion = Math.abs(mediumPos.pan - 128);
            const raveExcursion = Math.abs(ravePos.pan - 128);
            expect(raveExcursion).toBeLessThan(mediumExcursion);
        });
    });

    describe('setPattern / getPattern', () => {
        it('sets and gets pattern correctly', () => {
            const patterns: MovingHeadPattern[] = ['sweep', 'circle', 'bounce', 'figure8', 'random', 'strobe_pos', 'center'];

            for (const pattern of patterns) {
                controller.setPattern(pattern);
                expect(controller.getPattern()).toBe(pattern);
            }
        });

        it('pins position to center when pattern is center', () => {
            controller.setPattern('center');
            controller.getState('moving1', 'medium', false, 0);
            const moved = controller.getState('moving1', 'medium', true, 6000);

            expect(moved.pan).toBe(128);
            expect(moved.tilt).toBe(120);
        });

        it('produces positions on the circle pattern', () => {
            controller.setPattern('circle');
            controller.getState('moving1', 'medium', false, 0);
            const moved = controller.getState('moving1', 'medium', true, 6000);

            // First move advances phase from 0 to 1 (isFirst, not sync mode -> no offset)
            const theta = (1 / 8) * 2 * Math.PI;
            const expectedPan = Math.round(128 + 110 * Math.cos(theta));
            const expectedTilt = Math.round(120 + 50 * Math.sin(theta));

            expect(moved.pan).toBe(expectedPan);
            expect(moved.tilt).toBe(expectedTilt);
        });
    });

    describe('setSpeed / getSpeed', () => {
        it('sets and gets speed correctly', () => {
            controller.setSpeed(2.5);
            expect(controller.getSpeed()).toBe(2.5);
        });

        it('clamps speed to minimum 0.1', () => {
            controller.setSpeed(0);
            expect(controller.getSpeed()).toBe(0.1);

            controller.setSpeed(-1);
            expect(controller.getSpeed()).toBe(0.1);
        });

        it('clamps speed to maximum 5.0', () => {
            controller.setSpeed(10);
            expect(controller.getSpeed()).toBe(5.0);
        });

        it('scales the effective move interval by speed', () => {
            const initial = controller.getState('moving1', 'medium', false, 0);
            const stillWaiting = controller.getState('moving1', 'medium', true, 3000);
            // Default speed: medium hold is 5500ms, 3000ms elapsed should not trigger a move.
            expect(stillWaiting.pan).toBe(initial.pan);

            controller.reset();
            controller.setSpeed(2);
            const initial2 = controller.getState('moving1', 'medium', false, 0);
            const movedEarly = controller.getState('moving1', 'medium', true, 3000);
            // At 2x speed, effective hold is 2750ms, so 3000ms elapsed should trigger a move.
            expect(movedEarly.pan).not.toBe(initial2.pan);
        });
    });

    describe('setDimmerLevel / getDimmerLevel', () => {
        it('sets and gets dimmer level correctly', () => {
            controller.setDimmerLevel(0.8);
            expect(controller.getDimmerLevel()).toBe(0.8);
        });

        it('clamps dimmer to minimum 0', () => {
            controller.setDimmerLevel(-0.5);
            expect(controller.getDimmerLevel()).toBe(0);
        });

        it('clamps dimmer to maximum 1', () => {
            controller.setDimmerLevel(1.5);
            expect(controller.getDimmerLevel()).toBe(1);
        });
    });

    describe('isSyncMode', () => {
        it('returns false initially', () => {
            expect(controller.isSyncMode()).toBe(false);
        });

        it('does not immediately flip into sync mode on the first getState call', () => {
            // nextSyncToggleTime starts at 0, so `now >= nextSyncToggleTime` was
            // trivially true on the very first call regardless of `now`.
            controller.getState('moving1', 'medium', false, 0);
            expect(controller.isSyncMode()).toBe(false);
        });

        it('toggles sync mode after enough time', () => {
            // The first call only schedules the toggle window; it must not flip immediately.
            controller.getState('moving1', 'medium', false, 0);
            const initialSync = controller.isSyncMode();
            expect(initialSync).toBe(false);

            // A later call, once the scheduled toggle time has passed, should flip it.
            controller.getState('moving1', 'medium', false, 50000);

            expect(controller.isSyncMode()).toBe(!initialSync);
        });
    });

    describe('reset', () => {
        it('clears all states', () => {
            // Create some state
            controller.getState('moving1', 'medium', false, 0);
            controller.getState('moving2', 'medium', false, 0);

            controller.reset();

            // After reset, getting state should create fresh positions
            // We can't directly test internal state, but we can verify reset doesn't crash
            expect(controller.isSyncMode()).toBe(false);
        });

        it('resets sync mode to false', () => {
            // Schedule and pass the sync toggle window.
            controller.getState('moving1', 'medium', false, 0);
            controller.getState('moving1', 'medium', false, 50000);

            controller.reset();

            expect(controller.isSyncMode()).toBe(false);
        });

        it('allows re-initialization of heads after reset', () => {
            const pos1Before = controller.getState('moving1', 'medium', false, 0);

            controller.reset();

            const pos1After = controller.getState('moving1', 'medium', false, 0);

            // Should get fresh initial positions
            expect(pos1After).toBeDefined();
            expect(pos1After.pan).toEqual(pos1Before.pan);
        });
    });

    describe('multi-head coordination', () => {
        it('heads move independently in non-sync mode', () => {
            const head1Pos1 = controller.getState('moving1', 'medium', true, 0);
            const head2Pos1 = controller.getState('moving2', 'medium', true, 0);

            // Wait and trigger movement
            const head1Pos2 = controller.getState('moving1', 'medium', true, 2000);
            const head2Pos2 = controller.getState('moving2', 'medium', true, 2000);

            // Initial positions should be different (different phases)
            expect(head1Pos1.tilt).not.toBe(head2Pos1.tilt);
        });

        it('handles many rapid calls without error', () => {
            for (let i = 0; i < 100; i++) {
                const pos1 = controller.getState('moving1', 'rave', true, i * 100);
                const pos2 = controller.getState('moving2', 'rave', true, i * 100);

                expect(pos1.pan).toBeGreaterThanOrEqual(0);
                expect(pos1.pan).toBeLessThanOrEqual(255);
                expect(pos2.pan).toBeGreaterThanOrEqual(0);
                expect(pos2.pan).toBeLessThanOrEqual(255);
            }
        });
    });

    describe('mode-specific behavior', () => {
        const modes: ReactivityMode[] = ['easy', 'medium', 'very_reactive', 'rave'];

        it('returns valid positions for all modes', () => {
            for (const mode of modes) {
                controller.reset();
                const pos = controller.getState('moving1', mode, false, 0);

                expect(pos.pan).toBeGreaterThanOrEqual(0);
                expect(pos.pan).toBeLessThanOrEqual(255);
                expect(pos.tilt).toBeGreaterThanOrEqual(0);
                expect(pos.tilt).toBeLessThanOrEqual(127);
                expect(pos.dimmer).toBe(1.0);
            }
        });
    });
});
