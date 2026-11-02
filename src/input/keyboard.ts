/**
 * Turns live keyboard state into a PlayerInput snapshot.
 *
 * This is the only place that knows about the browser's keyboard. It reports
 * what is held down right now; it never decides what a key means.
 */

import type { KeyBinding, PlayerInput } from '../core/types';

export class Keyboard {
    readonly binding: KeyBinding;

    /** Keyboard codes currently held down. */
    private readonly down: Set<string>;

    constructor(binding: KeyBinding) {
        this.binding = binding;
        this.down = new Set();

        window.addEventListener('keydown', (e) => {
            this.down.add(e.code);
        });
        window.addEventListener('keyup', (e) => {
            this.down.delete(e.code);
        });
        // Releasing focus must clear keys, or a key would stay "held".
        window.addEventListener('blur', () => {
            this.down.clear();
        });
    }

    /** Snapshot the current state for the player that owns this binding. */
    read(): PlayerInput {
        const b = this.binding;
        const has = (code: string) => this.down.has(code);

        return {
            up: has(b.up),
            down: has(b.down),
            left: has(b.left),
            right: has(b.right),
            primary: has(b.primary),
            secondary: has(b.secondary),
        };
    }
}
