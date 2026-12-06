/**
 * The pre-match screen: who plays, as whom, with which keys.
 *
 * Plain DOM on purpose. The canvas is 16:9 and a form is not, and fighting the
 * canvas would buy nothing: the overlay hides, the game starts, and the two
 * never meet again.
 */

import type { KeyBinding } from '../core/types';

/** Who plays a slot: a person at the keyboard, or one of two bot levels. */
export type SlotMode = 'human' | 'bot' | 'easy';

export interface SlotChoice {
    /** Student id, or null for an empty slot. */
    readonly student: string | null;
    /**
     * 'human' reads the keyboard; 'bot' is the full-strength bot; 'easy' is
     * the same bot with a slow reaction and a bad aim, for demos.
     */
    readonly mode: SlotMode;
    readonly key: KeyBinding;
}

export interface Setup {
    readonly slots: readonly SlotChoice[];
}

const FIELDS: readonly (keyof KeyBinding)[] = [
    'up',
    'down',
    'left',
    'right',
    'primary',
    'secondary',
];

const LABELS: Record<keyof KeyBinding, string> = {
    up: '上',
    down: '下',
    left: '左',
    right: '右',
    primary: '主',
    secondary: '副',
};

/** Four different key sets, so two humans never start on the same keys. */
const DEFAULT_KEYS: readonly KeyBinding[] = [
    { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', primary: 'KeyT', secondary: 'KeyY' },
    { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL', primary: 'KeyO', secondary: 'KeyP' },
    { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', primary: 'KeyN', secondary: 'KeyM' },
    { up: 'Numpad8', down: 'Numpad5', left: 'Numpad4', right: 'Numpad6', primary: 'Numpad7', secondary: 'Numpad9' },
];

const SLOT_COUNT = 4;
const STORAGE = 'ustclash.setup';

function isKeyBinding(v: unknown): v is KeyBinding {
    if (typeof v !== 'object' || v === null) return false;
    const o = v as Record<string, unknown>;
    return FIELDS.every((f) => typeof o[f] === 'string');
}

function defaultSlots(ids: readonly string[]): SlotChoice[] {
    return Array.from({ length: SLOT_COUNT }, (_, i) => ({
        student: ids[i] ?? null,
        // Slots after the first default to the EASY bot: the common case is
        // "I want to show this to someone and beat it", not "I want to lose".
        mode: i > 0 ? 'easy' : 'human',
        key: DEFAULT_KEYS[i % DEFAULT_KEYS.length] as KeyBinding,
    }));
}

/** Read the saved setup, falling back to defaults for anything malformed. */
function loadSlots(ids: readonly string[]): SlotChoice[] {
    const fallback = defaultSlots(ids);

    try {
        const raw = localStorage.getItem(STORAGE);
        if (raw === null) return fallback;

        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed) || parsed.length !== SLOT_COUNT) return fallback;

        return fallback.map((base, i) => {
            const entry = parsed[i] as Partial<SlotChoice> | undefined;
            if (entry === null || typeof entry !== 'object') return base;

            const student =
                typeof entry.student === 'string' && ids.includes(entry.student)
                    ? entry.student
                    : null;

            // Old saves stored a boolean; keep them working instead of
            // silently turning every bot slot into a human one.
            const legacy = (entry as { bot?: unknown }).bot === true ? 'bot' : 'human';
            const mode =
                entry.mode === 'human' || entry.mode === 'easy' || entry.mode === 'bot'
                    ? entry.mode
                    : legacy;

            return {
                student,
                mode,
                key: isKeyBinding(entry.key) ? entry.key : base.key,
            };
        });
    } catch {
        return fallback;
    }
}

function option(value: string, label: string): HTMLOptionElement {
    const el = document.createElement('option');
    el.value = value;
    el.textContent = label;
    return el;
}

/**
 * Build the screen and wait for the player to press start.
 *
 * Resolves once, with the chosen slots; the overlay is already hidden by then.
 */
export function runSetup(ids: readonly string[]): Promise<Setup> {
    const root = document.querySelector<HTMLDivElement>('#setup');
    const list = document.querySelector<HTMLDivElement>('#slots');
    const startBtn = document.querySelector<HTMLButtonElement>('#start');
    const resetBtn = document.querySelector<HTMLButtonElement>('#reset');
    const conflictEl = document.querySelector<HTMLParagraphElement>('#conflict');

    if (root === null || list === null || startBtn === null || resetBtn === null || conflictEl === null) {
        throw new Error('setup screen markup is missing');
    }

    let slots = loadSlots(ids);
    let capturing: { slot: number; field: keyof KeyBinding } | null = null;

    const save = (): void => localStorage.setItem(STORAGE, JSON.stringify(slots));

    /** Keys used by more than one human slot, as a readable list. */
    const conflicts = (): string[] => {
        const seen = new Map<string, number>();
        const dup = new Set<string>();

        slots.forEach((slot, i) => {
            if (slot.student === null || slot.mode !== 'human') return;
            for (const field of FIELDS) {
                const code = slot.key[field];
                const owner = seen.get(code);
                if (owner !== undefined && owner !== i) dup.add(code);
                else seen.set(code, i);
            }
        });

        return [...dup];
    };

    const activeCount = (): number => slots.filter((s) => s.student !== null).length;

    const refreshFooter = (): void => {
        const dup = conflicts();
        conflictEl.textContent = dup.length > 0 ? `键位冲突：${dup.join('、')}` : '';
        startBtn.disabled = activeCount() < 2 || dup.length > 0;
    };

    const row = (index: number): HTMLElement => {
        const choice = slots[index] as SlotChoice;
        const el = document.createElement('div');
        el.className = 'slot';

        const tag = document.createElement('div');
        tag.className = 'tag';
        tag.textContent = `${index + 1}P`;

        const student = document.createElement('select');
        student.append(option('', '空'));
        for (const id of ids) student.append(option(id, id));
        student.value = choice.student ?? '';
        student.addEventListener('change', () => {
            slots[index] = { ...choice, student: student.value === '' ? null : student.value };
            save();
            render();
        });

        const who = document.createElement('select');
        who.append(
            option('human', '人类'),
            option('bot', '机器人'),
            option('easy', '机器人·简单'),
        );
        who.value = choice.mode;
        who.addEventListener('change', () => {
            const mode = who.value === 'bot' || who.value === 'easy' ? who.value : 'human';
            slots[index] = { ...choice, mode };
            save();
            render();
        });

        const keys = document.createElement('div');
        keys.className = choice.mode !== 'human' || choice.student === null ? 'keys hidden' : 'keys';

        for (const field of FIELDS) {
            const btn = document.createElement('button');
            btn.className = 'key';

            const waiting = capturing?.slot === index && capturing.field === field;
            if (waiting) btn.classList.add('waiting');

            const caption = document.createElement('small');
            caption.textContent = LABELS[field];
            btn.append(caption, document.createTextNode(waiting ? '按键…' : choice.key[field]));

            btn.addEventListener('click', () => {
                capturing = { slot: index, field };
                render();
            });

            keys.append(btn);
        }

        el.append(tag, student, who, keys);
        return el;
    };

    const render = (): void => {
        list.replaceChildren(...slots.map((_, i) => row(i)));
        refreshFooter();
    };

    window.addEventListener('keydown', (event) => {
        if (capturing === null) return;

        event.preventDefault();
        const { slot, field } = capturing;
        capturing = null;

        const choice = slots[slot] as SlotChoice;
        slots[slot] = { ...choice, key: { ...choice.key, [field]: event.code } };
        save();
        render();
    }, true);

    resetBtn.addEventListener('click', () => {
        slots = defaultSlots(ids);
        capturing = null;
        save();
        render();
    });

    render();

    return new Promise<Setup>((resolve) => {
        startBtn.addEventListener('click', () => {
            root.classList.add('hidden');
            resolve({ slots: slots.filter((s) => s.student !== null) });
        });
    });
}
