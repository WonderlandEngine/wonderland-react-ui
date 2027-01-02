import React, {useState} from 'react';
import {Button, Column, ProgressBar, Text} from '@wonderlandengine/react-ui/components';
import {scenario} from './host';

export const ReactUi = scenario(function RendererFixes() {
    const [updated, setUpdated] = useState(false);
    const [released, setReleased] = useState(false);

    return (
        <Column width="80%" padding={20} rowGap={12}>
            <Button
                hovered={{}}
                active={{}}
                padding={12}
                onClick={() => setUpdated((value) => !value)}
            >
                <Text>Toggle</Text>
            </Button>
            <Text
                textAlign={updated ? 'right' : 'left'}
                textWrap={updated ? 'soft' : 'none'}
                textEffect={updated ? 'shadow' : 'none'}
            >
                {updated ? 'Updated' : 'Initial'}
            </Text>
            <Button
                hovered={{}}
                active={{backgroundColor: 0xff0000ff}}
                padding={12}
                onUp={() => setReleased(true)}
            >
                <Text>Press</Text>
            </Button>
            <Text>{released ? 'Released' : 'Waiting'}</Text>
            <ProgressBar value={0} width={180} height={20} rounding={30} />
        </Column>
    );
});
