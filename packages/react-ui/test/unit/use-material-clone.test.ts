import {createElement, StrictMode, type ReactElement} from 'react';
import {describe, expect, it, vi} from 'vitest';
import type {Material} from '@wonderlandengine/api';
import {useMaterialClone} from '../../js/components/use-material-clone.js';
import {initializeRenderer} from '../../js/renderer.js';
import {createOwner} from './scene-mock.js';

/** Like the engine's materials, whose class lists the parameters. */
class FakeMaterial {
    static Parameters = new Set(['color', 'font', 'indices']);
    color = 'white';
    getColor = () => this.color;
    setColor = (color: string) => (this.color = color);
    /* The engine has no setter for fonts, and one for a single integer only. */
    getFont = () => 'font';
    getIndices = () => new Uint32Array([1, 2]);
    setIndices = vi.fn();
    clone = vi.fn(() => Object.assign(new FakeMaterial(), {color: this.color}));
}

async function createHost() {
    const owner = createOwner();
    const renderer = await initializeRenderer();
    return {
        render: (...children: (ReactElement | null)[]) =>
            renderer.render(createElement('container', null, ...children), owner),
        renderStrict: (...children: ReactElement[]) =>
            renderer.render(
                createElement(
                    StrictMode,
                    null,
                    createElement('container', null, ...children)
                ),
                owner
            ),
        unmount: () => renderer.unmountRoot(),
    };
}

/** Renders a component that reports the clone it gets. */
function createUser() {
    const clones = new Map<number, FakeMaterial | null>();
    const User = (props: {id: number; base: FakeMaterial; needed?: boolean}) => {
        const base = props.base as unknown as Material;
        const clone = useMaterialClone(base, props.needed) as unknown;
        clones.set(props.id, clone as FakeMaterial | null);
        return createElement('container');
    };
    return {
        clones,
        user: (id: number, base: FakeMaterial, needed?: boolean) =>
            createElement(User, {key: id, id, base, needed}),
    };
}

describe('useMaterialClone', () => {
    it('reuses the clones of unmounted components with their original parameters', async () => {
        const base = new FakeMaterial();
        const {clones, user} = createUser();
        const {render, unmount} = await createHost();
        try {
            render(user(1, base));
            const clone = clones.get(1)!;
            clone.setColor('red');
            render();
            render(user(2, base));
            expect(clones.get(2)).toBe(clone);
            expect(clone.color).toBe('white');
            expect(clone.setIndices).not.toHaveBeenCalled();
            expect(base.clone).toHaveBeenCalledOnce();

            /* It keeps its clone and the parameters when it is rendered again. */
            clone.setColor('blue');
            render(user(2, base), user(3, base));
            expect(clones.get(2)).toBe(clone);
            expect(clone.color).toBe('blue');
            expect(clones.get(3)).not.toBe(clone);
        } finally {
            unmount();
        }
    });

    it('makes no clone that is not needed, and gives up one that no longer is', async () => {
        const base = new FakeMaterial();
        const {clones, user} = createUser();
        const {render, unmount} = await createHost();
        try {
            render(user(1, base, false));
            expect(clones.get(1)).toBeNull();
            expect(base.clone).not.toHaveBeenCalled();

            render(user(1, base, true));
            const clone = clones.get(1);
            render(user(1, base, false));
            expect(clones.get(1)).toBeNull();
            render(user(1, base, false), user(2, base));
            expect(clones.get(2)).toBe(clone);
        } finally {
            unmount();
        }
    });

    it('only reuses clones of the same material', async () => {
        const [a, b] = [new FakeMaterial(), new FakeMaterial()];
        const {clones, user} = createUser();
        const {render, unmount} = await createHost();
        try {
            render(user(1, a));
            const cloneOfA = clones.get(1);
            render(user(1, b));
            expect(clones.get(1)).not.toBe(cloneOfA);
            render(user(1, b), user(2, b), user(3, a));
            expect(clones.get(2)).not.toBe(cloneOfA);
            expect(clones.get(3)).toBe(cloneOfA);
        } finally {
            unmount();
        }
    });

    it('gives mounted components different clones, also in strict mode', async () => {
        const base = new FakeMaterial();
        const {clones, user} = createUser();
        const {renderStrict, unmount} = await createHost();
        try {
            renderStrict(user(1, base), user(2, base));
            renderStrict(user(1, base), user(2, base), user(3, base), user(4, base));
            expect(new Set(clones.values()).size).toBe(4);
        } finally {
            unmount();
        }
    });
});
