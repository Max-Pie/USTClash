/**
 * A weapon's runtime state.
 *
 * A weapon owns no geometry and no art: it only decides WHEN a shot happens.
 * The game asks it for projs every step and pushes whatever it returns onto
 * the field.
 *
 * Three numbers are enough to describe every attack form so far:
 *   ammo        rounds left in the magazine
 *   cooldown    seconds until the next shot is allowed (<= 0 means ready)
 *   reloadLeft  seconds left in the current reload (0 means not reloading)
 *
 * Plus one flag: emptying the magazine also *un-arms* the trigger, so a key
 * still held through the reload cannot resume fire. The player has to let go
 * and press again, which keeps "one burst" and "the next burst" separate.
 */

import type { Player } from './player';
import type { Proj } from './proj';
import type { WeaponSpec } from './types';

export class Weapon {
    readonly spec: WeaponSpec;

    ammo = 0;
    cooldown = 0;
    reloadLeft = 0;

    /** Trigger state last step, so a non-auto weapon can tell an edge. */
    private held = false;

    /** Set when the magazine ran dry; only a release clears it. */
    private needsRelease = false;

    constructor(spec: WeaponSpec) {
        this.spec = spec;
        this.reset();
    }

    /**
     * Put the weapon back to its factory state.
     *
     * The game calls this when the owner respawns: a fresh body must not be
     * held back by a reload or a cooldown that started before it died.
     *
     * `held` is deliberately NOT cleared. A key held through the respawn is
     * still the same press, so it must not count as a fresh one on the frame
     * the player comes back: the trigger has to be released and pressed again.
     */
    reset(): void {
        this.ammo = this.spec.config.magazine;
        this.cooldown = 0;
        this.reloadLeft = 0;
        this.needsRelease = false;
    }

    /**
     * Advance one step and return the projs fired during it.
     *
     * A list, not one proj: a volley weapon (CS launches three at once) fires
     * several in a step and should not force its caller to change.
     */
    step(dt: number, held: boolean, owner: Player, dir: 1 | -1): Proj[] {
        const cfg = this.spec.config;
        const shots: Proj[] = [];

        // A release re-arms an emptied trigger. This is what forces the player
        // to let go and press again instead of holding through a reload.
        if (!held) this.needsRelease = false;

        // An auto weapon reads the key LEVEL; a non-auto one reads its EDGE,
        // so holding never repeats a single-shot weapon.
        const trigger = cfg.auto ? held : held && !this.held;
        this.held = held;

        this.cooldown -= dt;

        if (this.reloadLeft > 0) {
            this.reloadLeft -= dt;
            if (this.reloadLeft <= 0) {
                this.reloadLeft = 0;
                this.ammo = cfg.magazine;
            }
        } else if (this.ammo <= 0) {
            // A weapon with no reload time (a melee) is ready again at once;
            // the press edge is still what keeps it from spamming.
            this.ammo = cfg.magazine;
        } else if (!this.needsRelease && trigger && this.cooldown <= 0 && this.ammo > 0) {
            // One shot may be several projs (a volley), so take the whole list.
            shots.push(...this.spec.spawn(owner, dir));
            this.ammo -= 1;

            // Add the interval to the (negative) remainder instead of setting
            // it. The leftover fraction of a step carries into the next shot,
            // so the long-run rate is exactly 1 / interval.
            this.cooldown += cfg.interval;

            if (this.ammo <= 0) {
                this.reloadLeft = cfg.reload;
                this.needsRelease = true;
            }
        }

        // Idle time must not bank up, or a long pause would allow one shot per
        // step. Clamping only the idle case keeps the carry after a real shot.
        if (this.cooldown < 0) this.cooldown = 0;

        return shots;
    }
}
