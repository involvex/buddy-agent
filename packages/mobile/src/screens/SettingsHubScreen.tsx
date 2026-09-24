import React, {useState} from 'react'
import {View} from 'react-native'

import {SegmentBar} from '../components/SegmentBar'
import {screenStyle} from '../theme'
import {SettingsScreen} from './SettingsScreen'
import {UsageScreen} from './UsageScreen'

type SettingsSegment = 'config' | 'usage'

const SEGMENTS = [
	{id: 'config' as const, label: 'Config'},
	{id: 'usage' as const, label: 'Usage'},
]

export function SettingsHubScreen(): React.JSX.Element {
	const [segment, setSegment] = useState<SettingsSegment>('config')

	return (
		<View style={screenStyle}>
			<SegmentBar
				options={SEGMENTS}
				value={segment}
				onChange={setSegment}
			/>
			<View style={{flex: 1}}>
				{segment === 'config' ? <SettingsScreen /> : null}
				{segment === 'usage' ? <UsageScreen /> : null}
			</View>
		</View>
	)
}
