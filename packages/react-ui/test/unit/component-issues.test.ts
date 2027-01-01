import {afterEach, describe, expect, it, vi} from 'vitest';
import React, {createElement} from 'react';
import {
    TextComponent,
    type Material,
    type Prefab,
    type Texture,
} from '@wonderlandengine/api';
import {mock} from 'vitest-mock-extended';
import {
    Button,
    Image,
    MaterialContext,
    Panel,
    Panel9Slice,
    ProgressBar,
    Text,
} from '../../js/components.js';
import {ReactComp, ReactUiBase, initializeRenderer} from '../../js/renderer.js';
import {buildRoundedRectangleMeshProps} from '../../js/helpers/mesh-helpers.js';
import {Display} from 'yoga-layout/load';
import {resetWarnings} from '../../js/components/warn.js';
import {createOwner} from './scene-mock.js';

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return {promise, resolve, reject};
}

async function waitFor(predicate: () => boolean) {
    for (let attempt = 0; attempt < 20 && !predicate(); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(predicate()).toBe(true);
}

describe('Component regressions', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('warns once when panels have no material, and not when one is available', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const material = {clone: vi.fn(() => ({setColor: vi.fn()}))};
        resetWarnings();
        try {
            renderer.render(
                createElement(
                    'container',
                    {},
                    createElement(Panel, {width: 10}),
                    createElement(Panel, {width: 20}),
                    createElement(Panel, {
                        width: 20,
                        material: material as unknown as Material,
                    }),
                    createElement(
                        MaterialContext.Provider,
                        {value: {panelMaterial: material as unknown as Material}},
                        createElement(Panel, {width: 30})
                    )
                ),
                owner
            );
            expect(warn).toHaveBeenCalledOnce();
            expect(warn.mock.calls[0][0]).toMatch(/^Panel has no material/);

            /* A border-only panel is visible, so it doesn't warn. */
            resetWarnings();
            renderer.render(
                createElement(Panel, {
                    width: 10,
                    borderSize: 2,
                    borderMaterial: material as unknown as Material,
                }),
                owner
            );
            expect(warn).toHaveBeenCalledOnce();

            renderer.render(createElement(Panel9Slice, {width: 10}), owner);
            expect(warn).toHaveBeenCalledTimes(2);
            expect(warn.mock.calls[1][0]).toMatch(/^Panel9Slice has no material/);
        } finally {
            renderer.unmountRoot();
            resetWarnings();
        }
    });

    it('keeps Image hooks stable when the source changes type and material', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const reactErrors = vi.spyOn(console, 'error').mockImplementation(() => {});
        const clone = {
            flatTexture: null,
            engine: {textures: {load: vi.fn(() => Promise.resolve({} as Texture))}},
        };
        const base = {clone: vi.fn(() => clone)};
        const material = {flatTexture: null, engine: {textures: {load: vi.fn()}}};
        const texture = {} as Texture;
        const tree = (src: string | Texture, explicit?: Material) =>
            createElement(
                MaterialContext.Provider,
                {value: {panelMaterialTextured: base as unknown as Material}},
                createElement(Image, {src, material: explicit, width: 40, height: 40})
            );

        try {
            renderer.render(tree('/first.png'), owner);
            renderer.render(tree(texture, material as unknown as Material), owner);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(owner.renderCallback).toHaveBeenCalledTimes(2);
            expect(owner.setContext).toHaveBeenCalledOnce();
            expect(owner.setContext.mock.calls[0][0].root.props.material).toBe(material);
            expect(reactErrors).not.toHaveBeenCalled();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('does not let a stale image load replace the latest texture', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const reactErrors = vi.spyOn(console, 'error').mockImplementation(() => {});
        const requests: Array<ReturnType<typeof deferred<Texture>>> = [];
        const material = {
            flatTexture: null as Texture | null,
            engine: {
                textures: {
                    load: vi.fn(() => {
                        const request = deferred<Texture>();
                        requests.push(request);
                        return request.promise;
                    }),
                },
            },
        };
        const tree = (src: string) =>
            createElement(
                MaterialContext.Provider,
                {value: {}},
                createElement(Image, {
                    src,
                    material: material as unknown as Material,
                    width: 40,
                    height: 40,
                })
            );

        try {
            renderer.render(tree('/slow.png'), owner);
            await waitFor(() => requests.length === 1);
            renderer.render(tree('/fast.png'), owner);
            await waitFor(() => requests.length === 2);

            const slow = {} as Texture;
            const fast = {} as Texture;
            requests[1].resolve(fast);
            await new Promise((resolve) => setTimeout(resolve, 0));
            requests[0].resolve(slow);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(material.flatTexture).toBe(fast);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('does not apply an image load after its component unmounts', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const request = deferred<Texture>();
        const material = {
            flatTexture: null as Texture | null,
            engine: {textures: {load: vi.fn(() => request.promise)}},
        };

        try {
            renderer.render(
                createElement(Image, {
                    src: '/pending.png',
                    material: material as unknown as Material,
                    width: 40,
                    height: 40,
                }),
                owner
            );
            await waitFor(() => material.engine.textures.load.mock.calls.length === 1);
            renderer.unmountRoot();
            request.resolve({} as Texture);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(material.flatTexture).toBeNull();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('reports image texture load failures', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const error = new Error('Texture unavailable');
        const material = {
            flatTexture: null,
            engine: {textures: {load: vi.fn(() => Promise.reject(error))}},
        };
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

        try {
            renderer.render(
                createElement(Image, {
                    src: '/missing.png',
                    material: material as unknown as Material,
                    width: 40,
                    height: 40,
                }),
                owner
            );
            await waitFor(() => consoleError.mock.calls.length === 1);

            expect(consoleError).toHaveBeenCalledWith(
                'Failed to load image texture "/missing.png".',
                error
            );
        } finally {
            renderer.unmountRoot();
        }
    });

    it('keeps Text hooks stable when switching between inherited and explicit materials', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const reactErrors = vi.spyOn(console, 'error').mockImplementation(() => {});
        const cloned = {
            color: '#ffffff',
            setColor: vi.fn(),
            setEffectColor: vi.fn(),
        };
        const base = {color: '#ffffff', clone: vi.fn(() => cloned)};
        const explicit = {
            color: '#ffffff',
            setColor: vi.fn(),
            setEffectColor: vi.fn(),
        };
        const tree = (material?: Material) =>
            createElement(
                MaterialContext.Provider,
                {value: {textMaterial: base as unknown as Material}},
                createElement(Text, {text: 'Label', color: '#ffffff', material})
            );

        try {
            renderer.render(tree(explicit as unknown as Material), owner);
            renderer.render(tree(), owner);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(owner.renderCallback).toHaveBeenCalledTimes(2);
            expect(owner.setContext.mock.calls[0][0].root.props.material).toBe(cloned);
            expect(reactErrors).not.toHaveBeenCalled();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('clears Button active state when released outside and composes user handlers', async () => {
        class ScreenUI extends ReactUiBase {
            render() {
                return null;
            }
        }

        const renderer = await initializeRenderer();
        const ui = new ScreenUI(mock<Prefab>());
        const owner = createOwner();
        const onDown = vi.fn();
        const onUp = vi.fn();
        const tree = createElement(
            MaterialContext.Provider,
            {value: {}},
            createElement(
                Button,
                {
                    width: 100,
                    height: 100,
                    backgroundColor: '#111111',
                    hovered: {},
                    active: {backgroundColor: '#ff0000'},
                    onDown,
                    onUp,
                },
                'Press'
            )
        );

        try {
            renderer.render(tree, owner);
            const context = owner.setContext.mock.calls[0][0];
            ui.setContext(context);
            context.root!.node.calculateLayout(100, 100);
            ui.onDown({x: 10, y: 10, e: new PointerEvent('pointerdown')});
            expect(context.root!.props.backgroundColor).toBe('#ff0000');
            expect(onDown).toHaveBeenCalledOnce();

            ui.onUp({x: 150, y: 150, e: new PointerEvent('pointerup')});

            expect(context.root!.props.backgroundColor).toBe('#111111');
            expect(onUp).toHaveBeenCalledOnce();
        } finally {
            renderer.unmountRoot();
        }
    });

    it.each([
        {width: 20, value: 0},
        {width: 20, value: 0.01},
        {width: 180, value: 0.01},
        {width: 180, value: 1},
    ])(
        'keeps a $value-progress fill within its $width-unit track',
        async ({width, value}) => {
            const renderer = await initializeRenderer();
            const owner = createOwner();
            const tree = createElement(
                MaterialContext.Provider,
                {value: {}},
                createElement(ProgressBar, {
                    width,
                    height: 10,
                    value,
                })
            );

            try {
                renderer.render(tree, owner);
                const context = owner.setContext.mock.calls[0][0];
                const fill = context.wrappers.find(
                    (wrapper) => wrapper.props.width === `${100 * value}%`
                )!;
                context.root.node.calculateLayout(width, 10);

                if (value === 0) {
                    expect(fill.props.display).toBe(Display.None);
                    expect(fill.node.getComputedWidth()).toBe(0);
                } else {
                    expect(fill.props.display).toBeUndefined();
                    if (width === 180) {
                        expect(fill.node.getComputedWidth()).toBeGreaterThan(0);
                    }
                    expect(fill.node.getComputedWidth()).toBeLessThanOrEqual(width);
                }
            } finally {
                renderer.unmountRoot();
            }
        }
    );

    it('clamps rounded corners to half the available width and height', () => {
        const props = buildRoundedRectangleMeshProps({rounding: 30}, 20, 10, [1, 1]);
        expect(props.rounding).toBe(5);
    });
});

describe('Cloned materials', () => {
    const white = () => new Float32Array([1, 1, 1, 1]);

    /** Like the engine's materials, whose class lists the parameters. */
    class FakeMaterial {
        static Parameters = new Set(['color', 'effectColor', 'flatTexture']);
        color = white();
        effectColor = white();
        flatTexture: unknown = null;
        engine = {textures: {load: vi.fn()}};
        getColor = () => this.color.slice();
        setColor = vi.fn((color: Float32Array) => (this.color = color.slice()));
        getEffectColor = () => this.effectColor.slice();
        setEffectColor = (color: Float32Array) => (this.effectColor = color.slice());
        getFlatTexture = () => this.flatTexture;
        setFlatTexture = (texture: unknown) => (this.flatTexture = texture);
        getFont = () => null;
        clone = vi.fn(() => {
            const clone = new FakeMaterial();
            clone.engine = this.engine;
            return clone;
        });
    }

    async function setup() {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const materials = {
            panelMaterial: new FakeMaterial(),
            panelMaterialTextured: new FakeMaterial(),
            textMaterial: new FakeMaterial(),
        };
        const value = materials as unknown as Record<keyof typeof materials, Material>;
        return {
            ...materials,
            renderer,
            render: (...children: React.ReactNode[]) =>
                renderer.render(
                    createElement(
                        MaterialContext.Provider,
                        {value},
                        createElement('container', null, ...children)
                    ),
                    owner
                ),
            /** Props of the host element at the given index. */
            props: (index = 0) =>
                owner.setContext.mock.calls[0][0].root!.children[index].props,
            clones: () =>
                Object.values(materials).map(({clone}) => clone.mock.calls.length),
        };
    }

    it('are reused when components are mounted again', async () => {
        const {renderer, render, clones} = await setup();
        try {
            const mount = () =>
                render(
                    createElement(Panel, {key: 1, borderSize: 1}),
                    createElement(Panel9Slice, {key: 2}),
                    createElement(Image, {key: 3, src: {} as Texture, borderSize: 1}),
                    createElement(Text, {key: 4, text: 'Label'})
                );
            mount();
            expect(clones()).toEqual([3, 2, 1]);
            for (let i = 0; i < 3; i++) {
                render();
                mount();
            }
            expect(clones()).toEqual([3, 2, 1]);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('are only made for what a component draws itself', async () => {
        const {renderer, render, clones, props} = await setup();
        const own = new FakeMaterial() as unknown as Material;
        try {
            render(
                createElement(Panel, {
                    key: 1,
                    material: own,
                    borderMaterial: own,
                    borderSize: 1,
                }),
                createElement(Panel9Slice, {key: 2, material: own}),
                createElement(Image, {key: 3, material: own, src: {} as Texture}),
                createElement(Text, {key: 4, material: own, text: 'Label'})
            );
            expect(clones()).toEqual([0, 0, 0]);

            render(createElement(Panel, {key: 5}));
            expect(clones()).toEqual([1, 0, 0]);
            expect(props().borderMaterial).toBeNull();
            /* E.g. a button that gets a border while it is hovered */
            for (let i = 0; i < 3; i++) {
                render(createElement(Panel, {key: 5, borderSize: 1}));
                expect(props().borderMaterial).not.toBe(props().material);
                expect(props().borderMaterial).toBeTruthy();
                render(createElement(Panel, {key: 5}));
            }
            expect(clones()).toEqual([2, 0, 0]);
        } finally {
            renderer.unmountRoot();
        }
    });

    it("never come from the caller's materials", async () => {
        const {renderer, render, props} = await setup();
        const own = new FakeMaterial();
        const material = own as unknown as Material;
        const texture = {} as Texture;
        try {
            render(
                createElement(Text, {key: 1, material, color: '#ff0000', text: 'Own'}),
                createElement(Image, {key: 2, material, src: texture})
            );
            await new Promise((resolve) => setTimeout(resolve, 0));
            render(
                createElement(Text, {key: 3, text: 'Cloned'}),
                createElement(Image, {key: 4, src: texture})
            );
            expect(props(0).material).not.toBe(own);
            expect(props(1).material).not.toBe(own);
            expect(Array.from(own.color)).toEqual([1, 0, 0, 1]);
            expect(own.flatTexture).toBe(texture);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('do not keep the colors or texture of the previous component', async () => {
        const {renderer, render, props} = await setup();
        try {
            render(
                createElement(Text, {
                    key: 1,
                    text: 'Red',
                    color: '#ff0000',
                    textEffectColor: '#00ff00',
                }),
                createElement(Panel9Slice, {key: 2, texture: {} as Texture})
            );
            const used = [props(0).material, props(1).material];
            render();
            render(
                createElement(Text, {key: 3, text: 'Plain'}),
                createElement(Panel9Slice, {key: 4})
            );
            expect([props(0).material, props(1).material]).toEqual(used);
            expect(props(0).material).toBe(used[0]);
            expect(props(1).material).toBe(used[1]);
            expect(used[0].color).toEqual(white());
            expect(used[0].effectColor).toEqual(white());
            expect(used[1].flatTexture).toBeNull();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('do not get the texture of an unmounted Image that was still loading', async () => {
        const {renderer, render, props, panelMaterialTextured} = await setup();
        const request = deferred<Texture>();
        panelMaterialTextured.engine.textures.load.mockReturnValue(request.promise);
        try {
            render(createElement(Image, {key: 1, src: '/slow.png'}));
            const {material} = props();
            render();
            render(createElement(Panel9Slice, {key: 2}));
            expect(props().material).toBe(material);
            request.resolve({} as Texture);
            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(material.flatTexture).toBeNull();
        } finally {
            renderer.unmountRoot();
        }
    });
});
