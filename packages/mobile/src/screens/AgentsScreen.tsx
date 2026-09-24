import React, {useState} from 'react'
import {Alert, FlatList, Text, View} from 'react-native'

import {DiamondLabel} from '../components/DiamondLabel'
import {TerminalButton} from '../components/TerminalButton'
import {TerminalInput} from '../components/TerminalInput'
import {useApp} from '../context/AppContext'
import {cliUserId} from '../storage'
import {
	bodyStyle,
	colors,
	panelActiveStyle,
	panelStyle,
	screenStyle,
	spacing,
} from '../theme'

export function AgentsScreen(): React.JSX.Element {
	const {agents, setAgents, activeAgentId, setActiveAgentId} = useApp()
	const [label, setLabel] = useState('')
	const [id, setId] = useState('')

	const addAgent = async () => {
		const trimmedId =
			id.trim() || label.trim().toLowerCase().replace(/\s+/g, '-')
		const trimmedLabel = label.trim() || trimmedId
		if (!trimmedId) {
			Alert.alert('Agent id required')
			return
		}
		if (agents.some(a => a.id === trimmedId)) {
			Alert.alert('Agent id already exists')
			return
		}
		await setAgents([...agents, {id: trimmedId, label: trimmedLabel}])
		setLabel('')
		setId('')
	}

	const removeAgent = (agentId: string) => {
		if (agents.length <= 1) {
			Alert.alert('Keep at least one agent')
			return
		}
		Alert.alert('Delete agent?', agentId, [
			{text: 'Cancel', style: 'cancel'},
			{
				text: 'Delete',
				style: 'destructive',
				onPress: () => void setAgents(agents.filter(a => a.id !== agentId)),
			},
		])
	}

	return (
		<View style={[screenStyle, {padding: spacing.md}]}>
			<DiamondLabel>Agents</DiamondLabel>
			<Text
				style={[
					bodyStyle,
					{color: colors.textMuted, fontSize: 13, marginBottom: spacing.sm},
				]}
			>
				Local labels map to cli:&#123;id&#125; on the worker
			</Text>
			<FlatList
				data={agents}
				keyExtractor={item => item.id}
				style={{marginTop: spacing.md}}
				renderItem={({item}) => {
					const active = item.id === activeAgentId
					return (
						<View
							style={[
								active ? panelActiveStyle : panelStyle,
								{marginBottom: spacing.sm},
							]}
						>
							<Text
								style={[
									bodyStyle,
									{
										color: active ? colors.yellow : colors.primary,
										fontWeight: active ? '700' : '500',
									},
								]}
							>
								{active ? '✓ ' : ''}
								{item.label}
							</Text>
							<Text style={[bodyStyle, {color: colors.cyan, fontSize: 12}]}>
								{cliUserId(item.id)}
							</Text>
							<View
								style={{
									flexDirection: 'row',
									gap: spacing.sm,
									marginTop: spacing.sm,
								}}
							>
								<TerminalButton
									label={active ? 'ACTIVE' : 'SWITCH'}
									variant={active ? 'active' : 'primary'}
									disabled={active}
									onPress={() => void setActiveAgentId(item.id)}
								/>
								<TerminalButton
									label="DEL"
									variant="danger"
									onPress={() => removeAgent(item.id)}
								/>
							</View>
						</View>
					)
				}}
			/>
			<View style={{marginTop: spacing.lg, gap: spacing.sm}}>
				<Text style={[bodyStyle, {color: colors.cyan}]}>NEW AGENT</Text>
				<TerminalInput
					value={label}
					onChangeText={setLabel}
					placeholder="label"
				/>
				<TerminalInput
					value={id}
					onChangeText={setId}
					placeholder="id (optional)"
				/>
				<TerminalButton
					label="CREATE"
					onPress={() => void addAgent()}
				/>
			</View>
		</View>
	)
}
