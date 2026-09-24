import React, {useState} from 'react'
import {View} from 'react-native'

import {SegmentBar} from '../components/SegmentBar'
import {screenStyle} from '../theme'
import {AgentsScreen} from './AgentsScreen'
import {MemoriesScreen} from './MemoriesScreen'
import {ModelsScreen} from './ModelsScreen'
import {UsageScreen} from './UsageScreen'

type AgentsSegment = 'agents' | 'memory' | 'models' | 'usage'

const SEGMENTS = [
	{id: 'agents' as const, label: 'Agents'},
	{id: 'memory' as const, label: 'Memory'},
	{id: 'models' as const, label: 'Models'},
	{id: 'usage' as const, label: 'Usage'},
]

export function AgentsHubScreen(): React.JSX.Element {
	const [segment, setSegment] = useState<AgentsSegment>('agents')

	return (
		<View style={screenStyle}>
			<SegmentBar
				options={SEGMENTS}
				value={segment}
				onChange={setSegment}
			/>
			<View style={{flex: 1}}>
				{segment === 'agents' ? <AgentsScreen /> : null}
				{segment === 'memory' ? <MemoriesScreen /> : null}
				{segment === 'models' ? <ModelsScreen /> : null}
				{segment === 'usage' ? <UsageScreen /> : null}
			</View>
		</View>
	)
}
