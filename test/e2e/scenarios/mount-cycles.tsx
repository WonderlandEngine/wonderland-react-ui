import type {Texture} from '@wonderlandengine/api';
import React, {useContext, useState} from 'react';
import {
    Column,
    Image,
    MaterialContext,
    Panel,
    Panel9Slice,
    Text,
} from '@wonderlandengine/react-ui/components';
import {scenario} from './host';

/** What the test mounts: components with their own styles, or ones that use the defaults. */
export type MountedGroup = 'styled' | 'plain' | null;

declare global {
    interface Window {
        mountGroup?: (group: MountedGroup) => void;
    }
}

function StyledGroup() {
    /* The host component, which also has the demo's texture. */
    const {nineSliceTexture} = useContext(MaterialContext) as {nineSliceTexture?: Texture};
    return (
        <Column rowGap={10}>
            <Panel
                width={200}
                height={60}
                borderSize={4}
                borderColor="#00ff00"
                backgroundColor="#ff0000"
            >
                <Text color="#0000ff" textEffect="shadow" textEffectColor="#ff00ff">
                    Styled
                </Text>
            </Panel>
            {/* The same size, so it shares its meshes with the panel above. */}
            <Panel width={200} height={60} borderSize={4} />
            <Panel9Slice
                width={200}
                height={60}
                borderSize={10}
                texture={nineSliceTexture}
            />
            <Image src="Orange-grumpy-cat-.jpg" width={200} height={100} borderSize={2} />
        </Column>
    );
}

function PlainGroup() {
    return (
        <Column rowGap={10}>
            <Panel9Slice width={200} height={60} borderSize={10} />
            <Text>Plain</Text>
        </Column>
    );
}

export const ReactUi = scenario(function MountCycles() {
    const [group, setGroup] = useState<MountedGroup>(null);
    window.mountGroup = setGroup;
    return (
        <Column width="80%" padding={20} rowGap={12}>
            <Text>Ready</Text>
            {group === 'styled' && <StyledGroup />}
            {group === 'plain' && <PlainGroup />}
        </Column>
    );
});
