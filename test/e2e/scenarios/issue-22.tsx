import React, {useState} from 'react';
import {Align, FlexDirection, Justify} from '@wonderlandengine/react-ui';
import {Button, Column, Container, Text} from '@wonderlandengine/react-ui/components';
import {scenario} from './host';

export const ReactUi = scenario(function ToggleAlignment() {
    const [isOn, setIsOn] = useState(true);
    return (
        <Column width="80%" padding="8%">
            <Button
                backgroundColor={0x335588ff}
                hovered={{}}
                active={{}}
                padding={20}
                onClick={() => setIsOn(!isOn)}
            >
                <Text>Toggle</Text>
            </Button>
            {isOn ? (
                <Container
                    height={70}
                    marginTop={10}
                    justifyContent={Justify.SpaceBetween}
                    flexDirection={FlexDirection.Row}
                >
                    <Text>A</Text>
                </Container>
            ) : (
                <Container height={75} alignContent={Align.FlexStart} padding={10}>
                    <Text fontSize={20} textAlign="center">
                        B
                    </Text>
                </Container>
            )}
        </Column>
    );
});
