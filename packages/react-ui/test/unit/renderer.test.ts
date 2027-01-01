import {describe, it, expect, beforeEach, vi} from 'vitest';
import {createElement, Fragment, useState, type ReactNode} from 'react';
import {
    applyLayoutToSceneGraph,
    applyToYogaNode,
    Context,
    NodeWrapper,
    ReactComp,
    applyTextLayout,
    initializeRenderer,
    ReactUiBase,
    UISpace,
} from '../../js/renderer.js';
import {MeshCache} from '../../js/helpers/mesh-cache.js';
import {mock} from 'vitest-mock-extended';
import {
    Align,
    Config,
    Edge,
    FlexDirection,
    Node,
    PositionType,
    Unit,
    Yoga,
} from 'yoga-layout/load';
import {
    Alignment,
    Emitter,
    Material,
    Mesh,
    MeshAttribute,
    Object3D,
    Prefab,
    Scene,
    TextComponent,
    TextEffect,
    TextWrapMode,
    WonderlandEngine,
} from '@wonderlandengine/api';
import {createOwner} from './scene-mock.js';

function createRenderHost() {
    const owner = mock<ReactComp>();
    owner.engine = mock<WonderlandEngine>();
    owner.engine.scene = mock<Scene>();
    owner.engine.scene.addObject = vi.fn(() => mock<Object3D>({isDestroyed: false}));
    owner.object = mock<Object3D>();
    owner.scaling = [1, 1];
    let context!: Context;
    owner.setContext = vi.fn((next: Context) => (context = next));
    return {
        owner,
        get context() {
            return context;
        },
    };
}

describe('React reconciliation', () => {
    it('rejects multiple root siblings with a clear single-root message', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        expect(() =>
            renderer.render(
                createElement(
                    Fragment,
                    null,
                    createElement('container', {width: 10}),
                    createElement('container', {width: 20})
                ),
                host.owner
            )
        ).toThrow(/one root element.*wrap multiple root siblings in a container/i);
        renderer.unmountRoot();
    });

    it('accepts composite trees that produce a single host root', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        const EffectOnly = () => null;
        try {
            renderer.render(
                createElement(
                    Fragment,
                    null,
                    createElement(EffectOnly),
                    createElement('container', {width: 10})
                ),
                host.owner
            );
            expect(host.context.root!.props.width).toBe(10);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('replaces the single root when React commits a new keyed root', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        renderer.render(createElement('container', {key: 'before', width: 10}), host.owner);
        const previousRoot = host.context.root;

        renderer.render(createElement('container', {key: 'after', width: 20}), host.owner);

        expect(host.context.root).not.toBe(previousRoot);
        expect(host.context.root!.props.width).toBe(20);
        renderer.unmountRoot();
    });

    it('applies changed layout styles and restores defaults when styles are removed', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        const tree = (styled: boolean) =>
            createElement('container', {
                width: 100,
                ...(styled && {
                    padding: 20,
                    flexDirection: FlexDirection.Row,
                    alignSelf: Align.Center,
                }),
            });
        try {
            renderer.render(tree(false), host.owner);
            const root = host.context.root!;
            renderer.render(tree(true), host.owner);
            root.node.calculateLayout(100, 100);
            expect(host.context.root).toBe(root);
            expect(root.node.getComputedPadding(Edge.Left)).toBe(20);
            expect(root.node.getFlexDirection()).toBe(FlexDirection.Row);
            expect(root.node.getAlignSelf()).toBe(Align.Center);

            renderer.render(tree(false), host.owner);
            root.node.calculateLayout(100, 100);
            expect(root.node.getComputedPadding(Edge.Left)).toBe(0);
            expect(root.node.getFlexDirection()).toBe(FlexDirection.Column);
            expect(root.node.getAlignSelf()).toBe(Align.Auto);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('moves keyed children without rebuilding scene objects or changing their state', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        const onRender = vi.fn();
        let nextHeight = 1;
        const Item = () => {
            const [height] = useState(() => nextHeight++);
            return createElement('container', {height});
        };
        const tree = (keys: string[]) =>
            createElement(
                'container',
                {},
                keys.map((key) => createElement(Item, {key}))
            );
        try {
            renderer.render(tree(['a', 'b', 'c']), host.owner, onRender);
            const root = host.context.root!;
            const [a, b, c] = root.children;
            renderer.render(tree(['c', 'a', 'b']), host.owner, onRender);
            renderer.render(tree(['c', 'b', 'd', 'a']), host.owner, onRender);
            root.node.calculateLayout(100, 100);

            expect(root.children.map((child) => child.props.height)).toEqual([3, 2, 4, 1]);
            expect(root.children[0]).toBe(c);
            expect(root.children[1]).toBe(b);
            expect(root.children[3]).toBe(a);
            expect(root.node.getChildCount()).toBe(4);
            expect(
                Array.from({length: 4}, (_, i) => root.node.getChild(i).getComputedHeight())
            ).toEqual([3, 2, 4, 1]);
            expect(host.owner.engine.scene.addObject).toHaveBeenCalledTimes(5);
            expect(onRender).toHaveBeenCalledTimes(3);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('clears a removed root, supports remounting and frees the config once on final teardown', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        const tree = createElement('container', {}, createElement('container'));
        renderer.render(tree, host.owner);
        const context = host.context;
        const freeConfig = vi.spyOn(context.config, 'free');
        const destroySceneObject = context.root!.object.destroy;

        renderer.render(null, host.owner);
        expect(context.root).toBeNull();
        expect(context.wrappers).toHaveLength(0);
        expect(destroySceneObject).toHaveBeenCalledOnce();
        expect(freeConfig).not.toHaveBeenCalled();

        renderer.render(tree, host.owner);
        expect(host.context).toBe(context);
        expect(context.wrappers).toHaveLength(2);
        renderer.unmountRoot();
        renderer.unmountRoot();
        expect(context.root).toBeNull();
        expect(context.wrappers).toHaveLength(0);
        expect(freeConfig).toHaveBeenCalledOnce();
        expect(renderer.rootContainer).toBeNull();
    });

    it('combines nested offsets when computing world-space collider bounds', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        const absolute = (left: number, top: number, width: number, height: number) => ({
            left,
            top,
            width,
            height,
            position: PositionType.Absolute,
        });
        try {
            renderer.render(
                createElement(
                    'container',
                    {width: 100, height: 100},
                    createElement(
                        'container',
                        absolute(80, 10, 20, 20),
                        createElement('container', absolute(10, -20, 30, 20))
                    )
                ),
                host.owner
            );
            host.context.root!.node.calculateLayout(100, 100);
            expect(host.context.computeUIBounds()).toEqual({
                minX: 0,
                maxX: 120,
                minY: -10,
                maxY: 100,
            });
        } finally {
            renderer.unmountRoot();
        }
    });

    it('updates and recreates an outline when rounded panel geometry changes', () => {
        let width = 100;
        let height = 60;
        const meshResources: Array<{
            mesh: Mesh;
            positions: {set: ReturnType<typeof vi.fn>};
        }> = [];
        const engine = mock<WonderlandEngine>();
        engine.meshes.create = vi.fn(({vertexCount}: {vertexCount: number}) => {
            const positions = {set: vi.fn(), get: vi.fn()};
            const mesh = {
                vertexCount,
                attribute: vi.fn((attribute: MeshAttribute) =>
                    attribute === MeshAttribute.Position ? positions : undefined
                ),
                update: vi.fn(),
                destroy: vi.fn(),
            } as unknown as Mesh;
            meshResources.push({mesh, positions});
            return mesh;
        });

        const fill = {mesh: null as Mesh | null, material: null};
        const border = {mesh: null as Mesh | null, material: null, active: false};
        const meshObject = mock<Object3D>({isDestroyed: false});
        meshObject.getComponent = vi.fn((_type: unknown, index?: number) =>
            index === 1 ? border : fill
        );
        const object = mock<Object3D>({isDestroyed: false});
        object.findByNameDirect = vi.fn(() => [meshObject]);
        const yogaNode = mock<Node>();
        yogaNode.getComputedWidth = vi.fn(() => width);
        yogaNode.getComputedHeight = vi.fn(() => height);
        const wrapper = mock<NodeWrapper>();
        wrapper.tag = 'roundedRectangle';
        wrapper.node = yogaNode;
        wrapper.object = object;
        wrapper.parent = null;
        wrapper.children = [];
        wrapper.dirty = true;
        wrapper.meshes = {};
        wrapper.props = {
            borderSize: 2,
            rounding: 12,
            resolution: 4,
            material: mock(),
            borderMaterial: mock(),
        };
        const context = mock<Context>();
        context.meshes = new MeshCache();
        context.comp = mock<ReactComp>();
        context.comp.object = mock<Object3D>();
        context.comp.engine = engine;
        context.comp.scaling = [1, 1];

        applyLayoutToSceneGraph(wrapper, context, true);
        const borderPositions = meshResources[1].positions;
        const initialWrites = borderPositions.set.mock.calls.length;

        width = 120;
        applyLayoutToSceneGraph(wrapper, context, true);
        expect(borderPositions.set.mock.calls.length).toBeGreaterThan(initialWrites);

        wrapper.props.resolution = 6;
        expect(() => applyLayoutToSceneGraph(wrapper, context, true)).not.toThrow();
        expect(border.mesh).not.toBe(meshResources[1].mesh);
    });
});

describe('Layout pass', () => {
    /* Every node the pass updates resets its object's transform first. */
    function resetCounts(wrappers: NodeWrapper[]) {
        return wrappers.map(
            (w) =>
                (w.object.resetPositionRotation as ReturnType<typeof vi.fn>).mock.calls
                    .length
        );
    }

    async function renderTree() {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        renderer.render(
            createElement(
                'container',
                {width: 100, flexDirection: FlexDirection.Row},
                createElement(
                    'container',
                    {width: 40},
                    createElement('container', {height: 10})
                ),
                createElement('container', {width: 30})
            ),
            host.owner
        );
        const context = host.context;
        const root = context.root!;
        const [left, right] = root.children;
        const leaf = left.children[0];
        root.node.calculateLayout(100, 100);
        applyLayoutToSceneGraph(root, context);
        return {
            renderer,
            context,
            root,
            nodes: [root, left, leaf, right],
            left,
            leaf,
            right,
        };
    }

    it('updates no node when nothing changed since the last pass', async () => {
        const {renderer, context, root, nodes} = await renderTree();
        try {
            const before = resetCounts(nodes);
            /* Count writes to the children's parent, which reach native code. */
            const parentWrites = vi.fn();
            for (const n of nodes.slice(1)) {
                let parent = n.object.parent;
                Object.defineProperty(n.object, 'parent', {
                    get: () => parent,
                    set: (value) => {
                        parentWrites();
                        parent = value;
                    },
                });
            }
            root.node.calculateLayout(100, 100);
            applyLayoutToSceneGraph(root, context);

            /* Yoga always reports a new layout for the root it calculated from, but its
             * children keep their parent. */
            expect(resetCounts(nodes).slice(1)).toEqual(before.slice(1));
            expect(parentWrites).not.toHaveBeenCalled();
            expect(nodes.every((n) => !n.dirty)).toBe(true);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('updates a deep node whose props changed below clean ancestors, and only it', async () => {
        const {renderer, context, root, nodes, leaf} = await renderTree();
        try {
            const before = resetCounts(nodes);
            /* A prop that doesn't affect layout, as commitUpdate would apply it. */
            applyToYogaNode(leaf.tag, leaf.node, {...leaf.props, z: 2}, leaf);
            expect(leaf.dirty).toBe(true);
            root.node.calculateLayout(100, 100);

            applyLayoutToSceneGraph(root, context);
            const after = resetCounts(nodes);
            expect(after.map((count, i) => count - before[i]).slice(1)).toEqual([0, 1, 0]);
            expect(leaf.dirty).toBe(false);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('updates the nodes whose layout changed', async () => {
        const {renderer, context, root, nodes, left, right} = await renderTree();
        try {
            const before = resetCounts(nodes);
            applyToYogaNode(left.tag, left.node, {...left.props, width: 60}, left);
            root.node.calculateLayout(100, 100);
            applyLayoutToSceneGraph(root, context);

            const changed = resetCounts(nodes).map((count, i) => count - before[i] > 0);
            /* left resized, its stretched leaf with it, and right moved. */
            expect(changed.slice(1)).toEqual([true, true, true]);
            expect(right.node.getComputedLeft()).toBe(60);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('updates every node when forced, as after a viewport change', async () => {
        const {renderer, context, root, nodes} = await renderTree();
        try {
            const before = resetCounts(nodes);
            applyLayoutToSceneGraph(root, context, true);
            expect(resetCounts(nodes).map((count, i) => count - before[i])).toEqual([
                1, 1, 1, 1,
            ]);
        } finally {
            renderer.unmountRoot();
        }
    });

    describe('text measurement', () => {
        /* Scene objects whose text component's width grows with each character. */
        function createTextHost() {
            const host = createRenderHost();
            const measure = vi.fn();
            host.owner.engine.scene.addObject = vi.fn(() => {
                const object = mock<Object3D>({isDestroyed: false});
                const font = {getFont: () => ({emHeight: 1})};
                const text: any = {
                    text: '',
                    wrapMode: TextWrapMode.None,
                    /* The renderer assigns the owner's mock text material; keep a font. */
                    get material() {
                        return font;
                    },
                    set material(_value) {},
                    getBoundingBox: () => {
                        measure();
                        return Float32Array.of(0, 0, text.text.length / 100, 1);
                    },
                };
                object.getComponent = vi.fn(() => text);
                return object;
            });
            return {host, measure};
        }

        const tree = (text: string) =>
            createElement(
                'container',
                {width: 1000, alignItems: Align.FlexStart},
                createElement('text3d', {text, fontSize: 10})
            );

        it('does not re-measure unchanged text in later layout passes', async () => {
            const renderer = await initializeRenderer();
            const {host, measure} = createTextHost();
            const updateLayout = () => ReactUiBase.prototype.updateLayout.call(host.owner);
            try {
                renderer.render(tree('Hello'), host.owner);
                Object.assign(host.owner, {
                    ctx: host.context,
                    space: UISpace.Screen,
                    width: 1000,
                    height: 100,
                    viewportChanged: false,
                });
                updateLayout();
                expect(measure).toHaveBeenCalled();

                const root = host.context.root!;
                const text = root.children[0];
                measure.mockClear();
                updateLayout();
                expect(measure).not.toHaveBeenCalled();
                expect(text.node.isDirty()).toBe(false);
                expect(root.node.isDirty()).toBe(false);
            } finally {
                renderer.unmountRoot();
            }
        });

        it('re-measures text when it changes', async () => {
            const renderer = await initializeRenderer();
            const {host, measure} = createTextHost();
            try {
                renderer.render(tree('Hello'), host.owner);
                const root = host.context.root!;
                const text = root.children[0];
                root.node.calculateLayout(1000, 100);
                const width = text.node.getComputedWidth();
                expect(width).toBeGreaterThan(0);

                measure.mockClear();
                renderer.render(tree('Hello, world'), host.owner);
                root.node.calculateLayout(1000, 100);
                expect(measure).toHaveBeenCalled();
                /* Yoga rounds layout to whole pixels. */
                expect(text.node.getComputedWidth()).toBeGreaterThan(width * 2);
                expect(text.node.getWidth().unit).toBe(Unit.Undefined);
            } finally {
                renderer.unmountRoot();
            }
        });

        it('restores the wrap width after measuring text whose layout is unchanged', async () => {
            const renderer = await initializeRenderer();
            const {host} = createTextHost();
            const tree = (marginLeft?: number) =>
                createElement(
                    'container',
                    {},
                    createElement(
                        'container',
                        {marginLeft},
                        createElement(
                            'container',
                            {position: PositionType.Absolute},
                            createElement('text3d', {
                                text: 'Hello',
                                textWrap: 'soft',
                                width: '33%',
                            })
                        )
                    )
                );
            const updateLayout = () => ReactUiBase.prototype.updateLayout.call(host.owner);
            try {
                renderer.render(tree(), host.owner);
                Object.assign(host.owner, {
                    ctx: host.context,
                    space: UISpace.Screen,
                    width: 200,
                    height: 200,
                    viewportChanged: false,
                });
                updateLayout();
                const text = host.context.root!.children[0].children[0].children[0];
                const component = text.object.getComponent(TextComponent);
                const wrapWidth = component.wrapWidth;
                expect(wrapWidth).toBeGreaterThan(0);

                /* Yoga measures the text at other widths here, but keeps its layout. */
                renderer.render(tree(3), host.owner);
                updateLayout();
                expect(component.wrapWidth).toBe(wrapWidth);
            } finally {
                renderer.unmountRoot();
            }
        });

        it('recreates a destroyed text object before Yoga measures it', async () => {
            const renderer = await initializeRenderer();
            const {host, measure} = createTextHost();
            try {
                renderer.render(tree('Hello'), host.owner);
                Object.assign(host.owner, {
                    ctx: host.context,
                    space: UISpace.Screen,
                    width: 1000,
                    height: 100,
                    viewportChanged: false,
                });
                ReactUiBase.prototype.updateLayout.call(host.owner);
                const text = host.context.root!.children[0];
                const height = text.node.getComputedHeight();
                expect(height).toBeGreaterThan(0);

                /* A destroyed object has no text component to measure with. */
                const destroyed = text.object;
                destroyed.isDestroyed = true;
                destroyed.getComponent = vi.fn(() => null);
                text.node.markDirty();
                measure.mockClear();
                ReactUiBase.prototype.updateLayout.call(host.owner);

                expect(text.object).not.toBe(destroyed);
                expect(measure).toHaveBeenCalled();
                expect(text.node.getComputedHeight()).toBe(height);
            } finally {
                renderer.unmountRoot();
            }
        });
    });

    it('marks moved children dirty so their objects are reattached', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        const tree = (keys: string[]) =>
            createElement(
                'container',
                {},
                keys.map((key) => createElement('container', {key, height: 10}))
            );
        try {
            renderer.render(tree(['a', 'b']), host.owner);
            const root = host.context.root!;
            const [a] = root.children;
            root.node.calculateLayout(100, 100);
            applyLayoutToSceneGraph(root, host.context);
            expect(a.dirty).toBe(false);

            renderer.render(tree(['b', 'a']), host.owner);
            expect(root.children[1]).toBe(a);
            expect(a.dirty).toBe(true);
            root.node.calculateLayout(100, 100);
            applyLayoutToSceneGraph(root, host.context);
            expect(a.dirty).toBe(false);
            expect(a.object.parent).toBe(root.object);
        } finally {
            renderer.unmountRoot();
        }
    });
});

describe('Generated meshes', () => {
    type MockMesh = Mesh & {destroy: ReturnType<typeof vi.fn>; update: typeof vi.fn};

    async function setup() {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const create = owner.engine.meshes.create as ReturnType<typeof vi.fn>;
        const context = () => owner.setContext.mock.calls[0][0] as Context;
        const layout = () => {
            const {root} = context();
            root?.node.calculateLayout(500, 500);
            if (root) applyLayoutToSceneGraph(root, context());
        };
        return {
            renderer,
            owner,
            layout,
            /** Mount the given children of a container and lay them out. */
            render(...children: ReactNode[]) {
                renderer.render(createElement('container', null, ...children), owner);
                layout();
            },
            node: (index = 0) => context().root!.children[index],
            /** The mesh components of a node: its fill and its border. */
            components(index = 0) {
                const child = context().root!.children[index].object.children[0];
                return [child.getComponent('mesh', 0), child.getComponent('mesh', 1)];
            },
            created: () => create.mock.results.map(({value}) => value as MockMesh),
            alive: () => create.mock.results.filter(({value}) => !value.isDestroyed).length,
        };
    }
    const panel = (key: number, props = {}) =>
        createElement('roundedRectangle', {key, width: 100, height: 50, ...props});

    it('are freed when their nodes are unmounted', async () => {
        const {renderer, render, alive} = await setup();
        for (let i = 0; i < 3; i++) {
            render(
                panel(1, {borderSize: 2}),
                createElement(
                    'container',
                    {key: 2},
                    createElement('nineSlice', {width: 10, height: 10, borderSize: 2})
                )
            );
            expect(alive()).toBe(3);
            if (i < 2) {
                render();
                expect(alive()).toBe(0);
            }
        }
        renderer.unmountRoot();
        expect(alive()).toBe(0);
    });

    it('are freed when the UI component is destroyed', async () => {
        const {renderer, render, owner, alive} = await setup();
        class Ui extends ReactUiBase {
            render() {
                return null;
            }
        }
        const ui = new Ui(mock<Prefab>());
        ui.renderer = renderer;
        render(panel(1, {borderSize: 2}));
        ui.setContext(owner.setContext.mock.calls[0][0]);
        expect(alive()).toBe(2);
        ui.onDestroy();
        expect(alive()).toBe(0);
    });

    it('are replaced when the resolution changes', async () => {
        const {renderer, render, components, alive} = await setup();
        try {
            render(panel(1, {borderSize: 2, resolution: 4}));
            const [fill, border] = components().map((component) => component.mesh);
            render(panel(1, {borderSize: 2, resolution: 8}));
            expect(fill.destroy).toHaveBeenCalledOnce();
            expect(border.destroy).toHaveBeenCalledOnce();
            expect(alive()).toBe(2);
            expect(components().every(({mesh}) => !mesh.isDestroyed)).toBe(true);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('of a border are freed when it is removed', async () => {
        const {renderer, render, components, alive} = await setup();
        try {
            for (let i = 0; i < 2; i++) {
                render(panel(1, {borderSize: 2}));
                expect(components()[1]).toMatchObject({active: true});
                expect(components()[1].mesh.isDestroyed).toBe(false);
                expect(alive()).toBe(2);
                render(panel(1));
                expect(components()[1]).toMatchObject({active: false, mesh: null});
                expect(alive()).toBe(1);
            }
        } finally {
            renderer.unmountRoot();
        }
    });

    it('are shared by equal panels until the last one is removed', async () => {
        const {renderer, render, components, alive} = await setup();
        try {
            render(panel(1, {borderSize: 2}), panel(2, {borderSize: 2}));
            expect(alive()).toBe(2);
            const meshes = components(0).map(({mesh}) => mesh);
            expect(components(1).map(({mesh}) => mesh)).toEqual(meshes);

            render(panel(2, {borderSize: 2}));
            expect(alive()).toBe(2);
            expect(components().map(({mesh}) => mesh.isDestroyed)).toEqual([false, false]);
            render();
            expect(alive()).toBe(0);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('are not shared by panels that look different', async () => {
        const {renderer, render, alive} = await setup();
        try {
            render(
                panel(1, {borderSize: 2}),
                panel(2, {borderSize: 3}),
                panel(3, {borderSize: 2, roundTopLeft: false})
            );
            /* The border is around the fill, which is the same for the first two. */
            expect(alive()).toBe(5);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('are written into by a resized panel only if it is the only one', async () => {
        const {renderer, render, components, created} = await setup();
        try {
            render(panel(1), panel(2));
            const shared = components(0)[0].mesh;
            render(panel(1, {width: 200}), panel(2));
            expect(shared.update).toHaveBeenCalledOnce();
            expect(components(1)[0].mesh).toBe(shared);
            const count = created().length;
            const own = components(0)[0].mesh;
            expect(own).not.toBe(shared);

            render(panel(1, {width: 300}), panel(2));
            expect(components(0)[0].mesh).toBe(own);
            expect(own.update).toHaveBeenCalledTimes(2);
            expect(created()).toHaveLength(count);
        } finally {
            renderer.unmountRoot();
        }
    });

    it.each(['roundedRectangle', 'nineSlice', 'mesh'])(
        'never replace, change or free the mesh that the caller gives a %s',
        async (tag) => {
            const {renderer, owner, render, components, alive} = await setup();
            const mesh = (owner.engine.meshes as any).create({vertexCount: 16}) as MockMesh;
            const node = (props: object) =>
                createElement(tag, {key: 1, height: 9, ...props});
            render(node({width: 10, mesh}));
            expect(components()[0].mesh).toBe(mesh);
            render(node({width: 20, mesh}));
            if (tag !== 'mesh') {
                render(node({width: 30}));
                expect(components()[0].mesh).not.toBe(mesh);
                expect(alive()).toBe(2);
                render(node({width: 40, mesh}));
            }
            expect(components()[0].mesh).toBe(mesh);
            renderer.unmountRoot();
            expect(alive()).toBe(1);
            expect(mesh.update).not.toHaveBeenCalled();
            expect(mesh.destroy).not.toHaveBeenCalled();
        }
    );

    it('are shown again, and counted once, when an object is recreated', async () => {
        const {renderer, render, layout, node, components, alive} = await setup();
        render(panel(1, {borderSize: 2}));
        const before = components();
        const meshes = before.map(({mesh}) => mesh);
        node().object.destroy();
        layout();
        expect(components()[0]).not.toBe(before[0]);
        expect(components().map(({mesh}) => mesh)).toEqual(meshes);
        expect(components()[0].mesh).toBe(meshes[0]);
        expect(alive()).toBe(2);
        renderer.unmountRoot();
        expect(alive()).toBe(0);
    });
});

describe('Screen input', () => {
    class ScreenUI extends ReactUiBase {
        render() {
            return null;
        }
    }

    it('stops pointer dispatch when a move handler destroys the UI', async () => {
        const host = createRenderHost();
        const ui = new ScreenUI(mock<Prefab>());
        const renderer = await initializeRenderer();
        ui.renderer = renderer;
        ui.init();
        const onHover = vi.fn();
        const childMove = vi.fn();
        const tree = createElement(
            'container',
            {width: 100, height: 100, onMove: () => ui.onDestroy(), onHover},
            createElement('container', {width: 100, height: 100, onMove: childMove})
        );
        try {
            renderer.render(tree, host.owner);
            host.context.root!.node.calculateLayout(100, 100);
            ui.setContext(host.context);

            expect(() =>
                ui.onMove({x: 10, y: 10, e: new PointerEvent('pointermove')})
            ).not.toThrow();
            expect(ui.ctx).toBeNull();
            expect(host.context.root).toBeNull();
            expect(childMove).not.toHaveBeenCalled();
            expect(onHover).not.toHaveBeenCalled();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('releases only the presses of the input source that was released', async () => {
        const host = createRenderHost();
        const ui = new ScreenUI(mock<Prefab>());
        const renderer = await initializeRenderer();
        const upA = vi.fn();
        const upB = vi.fn();
        const tree = createElement(
            'container',
            {width: 200, height: 100, flexDirection: FlexDirection.Row},
            createElement('container', {
                width: 100,
                height: 100,
                onDown: vi.fn(),
                onUp: upA,
            }),
            createElement('container', {
                width: 100,
                height: 100,
                onDown: vi.fn(),
                onUp: upB,
            })
        );
        const left = {};
        const right = {};
        const e = new PointerEvent('pointerdown');
        try {
            renderer.render(tree, host.owner);
            host.context.root!.node.calculateLayout(200, 100);
            ui.setContext(host.context);

            ui.onDown({x: 10, y: 10, e, source: left});
            ui.onDown({x: 150, y: 10, e, source: right});
            ui.onUp({x: 150, y: 10, e, source: right});
            expect(upB).toHaveBeenCalledOnce();
            expect(upA).not.toHaveBeenCalled();

            ui.onUp({x: 500, y: 500, e, source: left});
            expect(upA).toHaveBeenCalledOnce();
            expect(upB).toHaveBeenCalledOnce();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('clears hover and releases only the leaving source, once, when it leaves the UI', async () => {
        const host = createRenderHost();
        const ui = new ScreenUI(mock<Prefab>());
        const renderer = await initializeRenderer();
        const upA = vi.fn();
        const upB = vi.fn();
        const unhoverA = vi.fn();
        const tree = createElement(
            'container',
            {width: 200, height: 100, flexDirection: FlexDirection.Row},
            createElement('container', {
                width: 100,
                height: 100,
                onDown: vi.fn(),
                onUp: upA,
                onHover: vi.fn(),
                onUnhover: unhoverA,
            }),
            createElement('container', {
                width: 100,
                height: 100,
                onDown: vi.fn(),
                onUp: upB,
            })
        );
        const leaving = {};
        const staying = {};
        const e = new PointerEvent('pointerdown');
        try {
            renderer.render(tree, host.owner);
            host.context.root!.node.calculateLayout(200, 100);
            ui.setContext(host.context);

            ui.onMove({x: 10, y: 10, e});
            ui.onDown({x: 10, y: 10, e, source: leaving});
            ui.onDown({x: 150, y: 10, e, source: staying});

            ui.onLeave({x: 10, y: 10, e, source: leaving});
            expect(unhoverA).toHaveBeenCalledOnce();
            expect(upA).toHaveBeenCalledOnce();
            expect(upB).not.toHaveBeenCalled();

            ui.onLeave({x: 10, y: 10, e, source: leaving});
            expect(unhoverA).toHaveBeenCalledOnce();
            expect(upA).toHaveBeenCalledOnce();
            expect(upB).not.toHaveBeenCalled();

            ui.onUp({x: 150, y: 10, e, source: staying});
            expect(upB).toHaveBeenCalledOnce();
            expect(upA).toHaveBeenCalledOnce();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('releases only pressed nodes and clears hover when the pointer is cancelled', async () => {
        const host = createRenderHost();
        const canvas = document.createElement('canvas');
        vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(
            new DOMRect(0, 0, 200, 100)
        );
        const engine = mock<WonderlandEngine>({canvas, onResize: new Emitter()});
        const ui = new ScreenUI(mock<Prefab>({engine}));
        ui.space = UISpace.Screen;
        const renderer = await initializeRenderer();
        ui.init();
        const a = {onDown: vi.fn(), onUp: vi.fn(), onHover: vi.fn(), onUnhover: vi.fn()};
        const b = {onDown: vi.fn(), onUp: vi.fn(), onHover: vi.fn(), onUnhover: vi.fn()};
        const dispatch = (type: string, clientX: number, isPrimary = true) =>
            canvas.dispatchEvent(
                new PointerEvent(type, {clientX, clientY: 0, isPrimary, pointerId: 1})
            );
        try {
            renderer.render(
                createElement(
                    'container',
                    {width: 200, height: 100, flexDirection: FlexDirection.Row},
                    createElement('container', {width: 100, height: 100, ...a}),
                    createElement('container', {width: 100, height: 100, ...b})
                ),
                host.owner
            );
            host.context.root!.node.calculateLayout(200, 100);
            ui.setContext(host.context);
            ui.onActivate();

            dispatch('pointermove', 150);
            dispatch('pointerdown', 150);
            dispatch('pointercancel', 0, false);
            expect(b.onUp).not.toHaveBeenCalled();

            /* Browsers report cancelled pointers at 0, 0, which is on top of `a`. */
            dispatch('pointercancel', 0);
            expect(b.onUp).toHaveBeenCalledOnce();
            expect(b.onUnhover).toHaveBeenCalledOnce();
            expect(a.onUp).not.toHaveBeenCalled();

            dispatch('pointermove', 10);
            expect(a.onHover).toHaveBeenCalledOnce();
        } finally {
            ui.onDeactivate();
            renderer.unmountRoot();
        }
    });

    it('releases pressed nodes that only handle onUp when the pointer is cancelled', async () => {
        const host = createRenderHost();
        const canvas = document.createElement('canvas');
        vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(
            new DOMRect(0, 0, 200, 100)
        );
        const capture = vi.fn();
        canvas.setPointerCapture = capture;
        const engine = mock<WonderlandEngine>({canvas, onResize: new Emitter()});
        const ui = new ScreenUI(mock<Prefab>({engine}));
        ui.space = UISpace.Screen;
        const renderer = await initializeRenderer();
        ui.init();
        const endDrag = vi.fn();
        const dispatch = (type: string, clientX: number) =>
            canvas.dispatchEvent(
                new PointerEvent(type, {
                    clientX,
                    clientY: 10,
                    isPrimary: true,
                    pointerId: 1,
                })
            );
        try {
            renderer.render(
                createElement(
                    'container',
                    {width: 200, height: 100},
                    createElement('container', {width: 100, height: 100, onUp: endDrag})
                ),
                host.owner
            );
            host.context.root!.node.calculateLayout(200, 100);
            ui.setContext(host.context);
            ui.onActivate();

            dispatch('pointerdown', 50);
            /* Without capture, a release outside the canvas would be missed. */
            expect(capture).toHaveBeenCalledWith(1);
            dispatch('pointercancel', 150);
            expect(endDrag).toHaveBeenCalledOnce();

            dispatch('pointercancel', 50);
            expect(endDrag).toHaveBeenCalledOnce();

            dispatch('pointerdown', 50);
            dispatch('pointerup', 50);
            expect(endDrag).toHaveBeenCalledTimes(2);
            dispatch('pointerup', 150);
            expect(endDrag).toHaveBeenCalledTimes(2);
        } finally {
            ui.onDeactivate();
            renderer.unmountRoot();
        }
    });

    it('pairs onUnhover with onHover when a press arrives before any move', async () => {
        const host = createRenderHost();
        const ui = new ScreenUI(mock<Prefab>());
        const renderer = await initializeRenderer();
        const onHover = vi.fn();
        const onUnhover = vi.fn();
        const e = new PointerEvent('pointerdown');
        try {
            renderer.render(
                createElement('container', {
                    width: 100,
                    height: 100,
                    onDown: vi.fn(),
                    onHover,
                    onUnhover,
                }),
                host.owner
            );
            host.context.root!.node.calculateLayout(100, 100);
            ui.setContext(host.context);

            /* A touch the browser takes over before it moves. */
            ui.onDown({x: 10, y: 10, e});
            ui.onLeave({x: 0, y: 0, e});
            expect(onHover).not.toHaveBeenCalled();
            expect(onUnhover).not.toHaveBeenCalled();

            /* A touch that moves after pressing. */
            ui.onDown({x: 10, y: 10, e});
            ui.onMove({x: 20, y: 10, e});
            expect(onHover).toHaveBeenCalledOnce();
            ui.onLeave({x: 0, y: 0, e});
            expect(onUnhover).toHaveBeenCalledOnce();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('captures the pointer when a screen-space press hits a node', async () => {
        const host = createRenderHost();
        const canvas = document.createElement('canvas');
        vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(
            new DOMRect(0, 0, 100, 100)
        );
        const capture = vi.fn();
        canvas.setPointerCapture = capture;
        const engine = mock<WonderlandEngine>({canvas, onResize: new Emitter()});
        const ui = new ScreenUI(mock<Prefab>({engine}));
        ui.space = UISpace.Screen;
        const renderer = await initializeRenderer();
        ui.init();
        try {
            renderer.render(
                createElement('container', {width: 50, height: 50, onDown: vi.fn()}),
                host.owner
            );
            host.context.root!.node.calculateLayout(100, 100);
            ui.setContext(host.context);
            ui.onActivate();

            const press = (clientX: number) =>
                canvas.dispatchEvent(
                    new PointerEvent('pointerdown', {
                        clientX,
                        clientY: 10,
                        isPrimary: true,
                        pointerId: 7,
                    })
                );
            press(80);
            expect(capture).not.toHaveBeenCalled();
            press(10);
            expect(capture).toHaveBeenCalledWith(7);
        } finally {
            ui.onDeactivate();
            renderer.unmountRoot();
        }
    });

    it.each([1, 2])(
        'handles offset-canvas pointer events at DPR %s only while active, including before a view is assigned',
        (dpr) => {
            const canvas = document.createElement('canvas');
            vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(
                new DOMRect(100, 50, 300, 200)
            );
            const removeListener = vi.spyOn(canvas, 'removeEventListener');
            const engine = mock<WonderlandEngine>({canvas, onResize: new Emitter()});
            const ui = new ScreenUI(mock<Prefab>({engine}));
            ui.space = UISpace.Screen;
            ui.dpr = dpr;
            ui.init();
            const onClick = vi.spyOn(ui, 'onClick');
            const onMove = vi.spyOn(ui, 'onMove');
            const onDown = vi.spyOn(ui, 'onDown');
            const onUp = vi.spyOn(ui, 'onUp');
            const onLeave = vi.spyOn(ui, 'onLeave');
            const dispatch = (type: string, isPrimary = true) => {
                const event = new PointerEvent(type, {
                    clientX: 115,
                    clientY: 60,
                    isPrimary,
                });
                canvas.dispatchEvent(event);
                return event;
            };

            ui.onActivate();
            for (const [type, handler] of [
                ['click', onClick],
                ['pointermove', onMove],
                ['pointerdown', onDown],
                ['pointerup', onUp],
                ['pointercancel', onLeave],
            ] as const) {
                const event = dispatch(type);
                expect(handler).toHaveBeenCalledWith({x: 15 * dpr, y: 10 * dpr, e: event});
            }
            dispatch('pointerdown', false);
            expect(onDown).toHaveBeenCalledOnce();
            expect(onUp).toHaveBeenCalledOnce();

            ui.onDeactivate();
            expect(removeListener).toHaveBeenCalledWith('click', ui.callbacks.click, {
                capture: true,
            });
            dispatch('click');
            expect(onClick).toHaveBeenCalledOnce();
            ui.onActivate();
            dispatch('click');
            expect(onClick).toHaveBeenCalledTimes(2);
            ui.onDeactivate();
        }
    );
});

describe('Renderer', () => {
    let mockContext: Context;
    let mockNodeWrapper: NodeWrapper;
    beforeEach(() => {
        mockContext = mock<Context>();
        mockContext.comp = mock<ReactComp>();
        mockContext.comp.object = mock<Object3D>();
        mockContext.comp.engine = mock<WonderlandEngine>();
        mockContext.comp.engine.scene = mock<Scene>();
        mockContext.comp.engine.scene.addObject = (obj: Object3D) => obj;

        mockNodeWrapper = mock<NodeWrapper>();
        mockNodeWrapper.node = mock<Node>();
        mockNodeWrapper.object = mock<Object3D>();
        mockNodeWrapper.parent = null;
        mockNodeWrapper.children = [];
    });

    describe('applyLayoutToSceneGraph', () => {
        it('should apply layout to scene graph nodes', () => {
            applyLayoutToSceneGraph(mockNodeWrapper, mockContext);
        });
    });

    describe('applyToYogaNode', () => {
        it('should apply properties to yoga node', () => {
            const tag = 'container';
            const node = mockNodeWrapper.node;
            const props = {
                width: 100,
                height: 200,
            };

            applyToYogaNode(tag, node, props, mockNodeWrapper, mockContext);

            expect(mockNodeWrapper.props).toEqual(props);
        });

        it('should apply events to yoga node', () => {
            const tag = 'container';
            const node = mockNodeWrapper.node;
            const props = {
                onHover: () => console.log('hover'),
                onUnhover: () => console.log('unhover'),
                onDown: () => console.log('down'),
                onUp: () => console.log('up'),
            };

            applyToYogaNode(tag, node, props, mockNodeWrapper, mockContext);

            expect(mockNodeWrapper.props).toEqual(props);
        });
    });

    describe('applyTextLayout', () => {
        it('should apply text layout to yoga node', () => {
            const props = {
                text: 'Hello World',
                fontSize: 24,
                textAlign: 'center',
                textWrap: 'soft',
                textEffect: 'shadow',
                textEffectColor: '#ff0000',
                textEffectOffset: [0.1, -0.1],
            };
            mockNodeWrapper.props = props;
            const obj = mockNodeWrapper.object;

            const textComp = mock<TextComponent>();
            obj.addComponent = vi.fn((_, x) => {
                textComp.text = x.text;
                textComp.alignment = x.alignment;
                textComp.effect = x.effect;
                textComp.effectOffset = x.effectOffset;
                textComp.verticalAlignment = x.verticalAlignment;
                textComp.wrapMode = x.wrapMode;
                textComp.material = x.material;
                return textComp;
            });

            applyTextLayout(mockNodeWrapper, obj, mockContext);

            expect(textComp.text).toBe(props.text);
            expect(textComp.alignment).toBe(Alignment.Center);
            expect(textComp.wrapMode).toBe(TextWrapMode.Soft);
            expect(textComp.effect).toBe(TextEffect.Shadow);
            expect(textComp.effectOffset).toEqual([0.1, -0.1]);
        });

        it('updates reused text component properties and restores their defaults', () => {
            const wrapper = mockNodeWrapper;
            const object = wrapper.object;
            const textComponent = mock<TextComponent>({
                text: 'Old text',
                alignment: Alignment.Left,
                effect: TextEffect.Shadow,
                effectOffset: [0.1, -0.1],
                wrapMode: TextWrapMode.Soft,
            });
            object.getComponent = vi.fn(() => textComponent);
            object.setScalingLocal = vi.fn();
            wrapper.node.getComputedWidth = vi.fn(() => 100);
            mockContext.comp.scaling = [1, 1];
            wrapper.props = {
                text: 'Updated',
                textAlign: 'right',
                textWrap: 'clip',
                textEffect: 'none',
                textEffectOffset: [0, 0],
            };

            applyTextLayout(wrapper, object, mockContext);

            expect(textComponent.text).toBe('Updated');
            expect(textComponent.alignment).toBe(Alignment.Right);
            expect(textComponent.wrapMode).toBe(TextWrapMode.Clip);
            expect(textComponent.effect).toBe(TextEffect.None);
            expect(textComponent.effectOffset).toEqual([0, 0]);

            wrapper.props = {};
            applyTextLayout(wrapper, object, mockContext);
            expect(textComponent.alignment).toBe(Alignment.Left);
            expect(textComponent.wrapMode).toBe(TextWrapMode.None);
            expect(textComponent.effect).toBe(TextEffect.None);
            expect(textComponent.effectOffset).toEqual([0, 0]);
        });

        it('keeps the fallback text material when called without a context', () => {
            const fallback = mock<Material>();
            const textComponent = mock<TextComponent>({text: 'Same', material: fallback});
            mockNodeWrapper.object.getComponent = vi.fn(() => textComponent);
            mockNodeWrapper.props = {text: 'Same'};
            mockContext.comp.textMaterial = fallback;
            mockNodeWrapper.ctx = mockContext;

            applyToYogaNode(
                'text3d',
                mockNodeWrapper.node,
                {text: 'Same'},
                mockNodeWrapper
            );

            expect(textComponent.material).toBe(fallback);
        });

        it('invalidates text measurement when font size, wrapping or material changes', () => {
            const textComponent = mock<TextComponent>({text: 'Same'});
            mockNodeWrapper.object.getComponent = vi.fn(() => textComponent);
            mockNodeWrapper.props = {
                text: 'Same',
                fontSize: 20,
                textWrap: 'none',
                material: mock(),
            };
            const markDirty = vi.fn();
            mockNodeWrapper.node.markDirty = markDirty;

            applyToYogaNode(
                'text3d',
                mockNodeWrapper.node,
                {
                    text: 'Same',
                    fontSize: 30,
                    textWrap: 'soft',
                    material: mock(),
                },
                mockNodeWrapper,
                mockContext
            );

            expect(markDirty).toHaveBeenCalledOnce();
        });

        it('updates and resets alignment on an existing text component', () => {
            const obj = mockNodeWrapper.object;
            const textComp = mock<TextComponent>();
            textComp.alignment = Alignment.Left;
            obj.getComponent = vi.fn(() => textComp);

            for (const [textAlign, alignment] of [
                ['center', Alignment.Center],
                ['right', Alignment.Right],
                [undefined, Alignment.Left],
            ] as const) {
                mockNodeWrapper.props = {textAlign};
                applyTextLayout(mockNodeWrapper, obj, mockContext);
                expect(textComp.alignment).toBe(alignment);
            }
            expect(obj.addComponent).not.toHaveBeenCalled();
        });
    });
});

describe('Context', () => {
    describe('constructor', () => {
        it('should create a Context instance', () => {
            const mockComp = mock<ReactComp>();
            const mockYoga = mock<Yoga>();
            const mockConfig = mock<Config>();
            mockYoga.Config.create = vi.fn(() => mockConfig);
            const context = new Context(mockComp, mockYoga);
            expect(context).toBeInstanceOf(Context);
            expect(context.comp).toBe(mockComp);
            expect(mockYoga.Config.create).toHaveBeenCalled();
            expect(context.config).toBe(mockConfig);
        });
    });

    describe('computeUIBounds', () => {
        it('should compute UI bounds', () => {
            const mockComp = mock<ReactComp>();
            const mockYoga = mock<Yoga>();
            const mockConfig = mock<Config>();
            mockYoga.Config.create = vi.fn(() => mockConfig);
            const context = new Context(mockComp, mockYoga);
            context.root = mock<NodeWrapper>();
            context.root.children = [];
            context.root.node = mock<Node>();

            const minX = 10;
            const minY = 20;
            const width = 30;
            const height = 40;

            context.root.node.getComputedLeft = vi.fn(() => minX);
            context.root.node.getComputedTop = vi.fn(() => minY);
            context.root.node.getComputedWidth = vi.fn(() => width);
            context.root.node.getComputedHeight = vi.fn(() => height);

            const bounds = context.computeUIBounds();

            expect(bounds.minX).toEqual(minX);
            expect(bounds.maxX).toEqual(minX + width);
            expect(bounds.minY).toEqual(minY);
            expect(bounds.maxY).toEqual(minY + height);
        });

        it('should handle NaN with an error', () => {
            const mockComp = mock<ReactComp>();
            const mockYoga = mock<Yoga>();
            const mockConfig = mock<Config>();
            mockYoga.Config.create = vi.fn(() => mockConfig);
            const context = new Context(mockComp, mockYoga);
            context.root = mock<NodeWrapper>();
            context.root.children = [];
            context.root.node = mock<Node>();

            const minX = NaN;
            const minY = NaN;
            const width = NaN;
            const height = NaN;

            context.root.node.getComputedLeft = vi.fn(() => minX);
            context.root.node.getComputedTop = vi.fn(() => minY);
            context.root.node.getComputedWidth = vi.fn(() => width);
            context.root.node.getComputedHeight = vi.fn(() => height);

            expect(() => {
                context.computeUIBounds();
            }).toThrowError('Context.computeUIBounds: Invalid layout values detected');
        });
    });
});
