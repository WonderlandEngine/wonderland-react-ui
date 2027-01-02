import React from 'react';
import {MaterialContext} from '@wonderlandengine/react-ui/components';
import {ReactUi as WorldspaceUi} from '../../../examples/demo/js/react-ui';

export function scenario(Scenario: React.ComponentType): typeof WorldspaceUi {
    return class extends WorldspaceUi {
        override render() {
            return (
                <MaterialContext.Provider value={this}>
                    <Scenario />
                </MaterialContext.Provider>
            );
        }
    };
}
