/* Type-level tests, checked by `npm run test:types` (tsc); nothing here runs. */
import {useRef} from 'react';
import type {Material, Mesh, Object3D, Texture} from '@wonderlandengine/api';
import {Align, FlexDirection} from '../../js/index.js';
import type {HostElements, TextProps} from '../../js/index.js';
import {Panel, Text} from '../../js/components.js';

declare const material: Material;
declare const mesh: Mesh;
declare const texture: Texture;

export function HostElements() {
    const ref = useRef<Object3D>(null);
    return (
        <container
            ref={ref}
            width="100%"
            flexDirection={FlexDirection.Row}
            alignItems={Align.Center}
            onClick={({x, y, e}) => console.log(x, y, e.button)}
        >
            <roundedRectangle
                material={material}
                borderMaterial={material}
                borderSize={2}
                rounding={8}
                roundTopLeft={false}
            >
                <text3d text="Hello" fontSize={20} textAlign="center" textWrap="soft" />
            </roundedRectangle>
            <nineSlice material={material} texture={texture} borderSize={10} />
            <mesh material={material} mesh={mesh} z={1} />
            <Panel rounding={4}>
                <Text text="Components still work" />
            </Panel>
        </container>
    );
}

export function RejectsWrongProps() {
    return (
        <container>
            {/* @ts-expect-error width is a number, 'auto' or a percentage */}
            <container width="wide" />
            {/* @ts-expect-error textAlign has a fixed set of values */}
            <text3d text="x" textAlign="middle" />
            {/* @ts-expect-error text3d takes its text as a prop, not children */}
            <text3d>Hello</text3d>
            {/* @ts-expect-error not a host element of this renderer */}
            <sprite />
        </container>
    );
}

/* HostElements is part of the public entry point. */
export const textProps: HostElements['text3d'] = {text: 'Hi', fontSize: 12};
export const sameProps: TextProps = textProps;
