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
	const {agents, setAgents, activeAgentId, setActiveAgentId, settings} =
		useApp()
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

	const saveDefaultFor = async (agentId: string) => {
		const next = agents.map(a =>
			a.id === agentId
				? {
						...a,
						defaultModel: {
							provider: settings.selectedProvider,
							model:
								settings.selectedModel ||
								settings.localModelName ||
								'local-gguf',
							modelMode: settings.modelMode,
						},
					}
				: a,
		)
		await setAgents(next)
		Alert.alert('Saved', 'Current model stored as this agent’s default.')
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
				Local labels map to cli:&#123;id&#125;. Each agent can remember a
				default model (set below or via Chat → Swap → Save as agent default).
			</Text>
			<FlatList
				data={agents}
				keyExtractor={item => item.id}
				style={{marginTop: spacing.md}}
				renderItem={({item}) => {
					const active = item.id === activeAgentId
					const def = item.defaultModel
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
										color: active ? colors.primary : colors.text,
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
							<Text
								style={[
									bodyStyle,
									{color: colors.textMuted, fontSize: 11, marginTop: 4},
								]}
							>
								{def
									? `Default: ${def.modelMode} · ${def.provider} · ${def.model}`
									: 'No default model'}
							</Text>
							<View
								style={{
									flexDirection: 'row',
									gap: spacing.sm,
									marginTop: spacing.sm,
									flexWrap: 'wrap',
								}}
							>
								<TerminalButton
									label={active ? 'Active' : 'Switch'}
									variant={active ? 'active' : 'primary'}
									disabled={active}
									onPress={() => void setActiveAgentId(item.id)}
								/>
								<TerminalButton
									label="Set default"
									variant="muted"
									onPress={() => void saveDefaultFor(item.id)}
								/>
								<TerminalButton
									label="Del"
									variant="danger"
									onPress={() => removeAgent(item.id)}
								/>
							</View>
						</View>
					)
				}}
			/>
			<View style={{marginTop: spacing.lg, gap: spacing.sm}}>
				<Text style={[bodyStyle, {color: colors.cyan}]}>New agent</Text>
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
					label="Create"
					onPress={() => void addAgent()}
				/>
			</View>
		</View>
	)
}
