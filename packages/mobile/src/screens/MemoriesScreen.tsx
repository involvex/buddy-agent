import type {BottomTabNavigationProp} from '@react-navigation/bottom-tabs'
import {useNavigation} from '@react-navigation/native'
import React, {useCallback, useEffect, useState} from 'react'
import {Alert, FlatList, RefreshControl, Text, View} from 'react-native'

import {ApiError} from '../api'
import {DiamondLabel} from '../components/DiamondLabel'
import {TerminalButton} from '../components/TerminalButton'
import {TerminalInput} from '../components/TerminalInput'
import {useApp} from '../context/AppContext'
import type {RootTabParamList} from '../navigation/types'
import {bodyStyle, colors, panelStyle, screenStyle, spacing} from '../theme'
import type {D1UserFact} from '../types'

export function MemoriesScreen(): React.JSX.Element {
	const navigation =
		useNavigation<BottomTabNavigationProp<RootTabParamList>>()
	const {api, effectiveUserId} = useApp()
	const [facts, setFacts] = useState<D1UserFact[]>([])
	const [semantic, setSemantic] = useState<{content: string; score: number}[]>(
		[],
	)
	const [query, setQuery] = useState('')
	const [loading, setLoading] = useState(false)
	const [category, setCategory] = useState('general')
	const [key, setKey] = useState('')
	const [value, setValue] = useState('')
	const [error, setError] = useState<string | null>(null)

	const load = useCallback(async () => {
		if (!api) {
			setError('Set worker URL + CLI secret in Settings')
			return
		}
		setLoading(true)
		setError(null)
		try {
			const res = await api.getMemories(effectiveUserId, query)
			setFacts(res.facts)
			setSemantic(res.semantic ?? [])
		} catch (err) {
			setError(err instanceof ApiError ? err.message : String(err))
		} finally {
			setLoading(false)
		}
	}, [api, effectiveUserId, query])

	useEffect(() => {
		void load()
	}, [load])

	const create = async () => {
		if (!api) return
		if (!key.trim() || !value.trim()) {
			Alert.alert('Key and value required')
			return
		}
		try {
			await api.createMemory({
				userId: effectiveUserId,
				category: category.trim() || 'general',
				key: key.trim(),
				value: value.trim(),
			})
			setKey('')
			setValue('')
			await load()
		} catch (err) {
			Alert.alert('Error', err instanceof ApiError ? err.message : String(err))
		}
	}

	const deleteFact = (fact: D1UserFact) => {
		if (!api) return
		Alert.alert('Delete memory?', fact.key, [
			{text: 'Cancel', style: 'cancel'},
			{
				text: 'Delete',
				style: 'destructive',
				onPress: () =>
					void api.deleteMemory(fact.id, effectiveUserId).then(load),
			},
		])
	}

	const useInChat = (text: string) => {
		const draft = text.trim()
		if (!draft) return
		navigation.navigate('Chat', {draft})
	}

	const factDraft = (fact: D1UserFact): string =>
		`[${fact.category}] ${fact.key}: ${fact.value}`


	return (
		<View style={screenStyle}>
			<View style={{padding: spacing.md, gap: spacing.sm}}>
				<DiamondLabel>{`user: ${effectiveUserId}`}</DiamondLabel>
				<TerminalInput
					value={query}
					onChangeText={setQuery}
					placeholder="search D1 facts + semantic brain…"
					onSubmitEditing={() => void load()}
				/>
				<TerminalButton
					label={loading ? 'Searching…' : 'Search brain'}
					variant="active"
					onPress={() => void load()}
				/>
				{error ? (
					<Text style={[bodyStyle, {color: colors.red}]}>{error}</Text>
				) : null}
				{query.trim() && semantic.length > 0 ? (
					<Text style={[bodyStyle, {color: colors.cyan, fontWeight: '700'}]}>
						Semantic (Supermemory) — {semantic.length}
					</Text>
				) : null}
				{query.trim()
					? semantic.slice(0, 8).map((s, i) => (
							<View
								key={`sem-${i}-${s.score}`}
								style={[
									panelStyle,
									{
										borderColor: colors.cyan,
										backgroundColor: colors.activeFill,
									},
								]}
							>
								<Text
									style={[
										bodyStyle,
										{color: colors.cyan, fontSize: 11, fontWeight: '700'},
									]}
								>
									score {(s.score * 100).toFixed(0)}% · used by Buddy retrieval
								</Text>
								<Text style={bodyStyle}>{s.content}</Text>
								<TerminalButton
									label="Show in chat"
									variant="muted"
									style={{marginTop: spacing.sm}}
									onPress={() => useInChat(s.content)}
								/>
							</View>
						))
					: null}
				{query.trim() ? (
					<Text style={[bodyStyle, {color: colors.yellow, fontWeight: '700'}]}>
						Structured facts (D1) — {facts.length}
					</Text>
				) : null}
			</View>
			<FlatList
				data={facts}
				keyExtractor={item => item.id}
				refreshControl={
					<RefreshControl
						refreshing={loading}
						onRefresh={() => void load()}
						tintColor={colors.primary}
						colors={[colors.primary]}
					/>
				}
				contentContainerStyle={{padding: spacing.md, gap: spacing.sm}}
				renderItem={({item}) => (
					<View style={panelStyle}>
						<Text
							style={[bodyStyle, {color: colors.yellow, fontWeight: '700'}]}
						>
							[{item.category}] {item.key}
						</Text>
						<Text style={bodyStyle}>{item.value}</Text>
						<View
							style={{
								marginTop: spacing.sm,
								flexDirection: 'row',
								flexWrap: 'wrap',
								gap: spacing.sm,
							}}
						>
							<TerminalButton
								label="Show in chat"
								variant="muted"
								onPress={() => useInChat(factDraft(item))}
							/>
							<TerminalButton
								label="DELETE"
								variant="danger"
								onPress={() => deleteFact(item)}
							/>
						</View>
					</View>
				)}
				ListEmptyComponent={
					!loading ? (
						<Text style={[bodyStyle, {color: colors.textMuted}]}>
							{query.trim()
								? 'No structured facts matched — check semantic hits above.'
								: 'No memories yet. Say “remember …” in Chat or add below.'}
						</Text>
					) : undefined
				}
			/>
			<View
				style={{
					padding: spacing.md,
					borderTopWidth: 2,
					borderColor: colors.borderBright,
					backgroundColor: colors.dimFill,
					gap: spacing.sm,
				}}
			>
				<Text style={[bodyStyle, {color: colors.cyan, fontWeight: '700'}]}>
					ADD
				</Text>
				<TerminalInput
					value={category}
					onChangeText={setCategory}
					placeholder="category"
				/>
				<TerminalInput
					value={key}
					onChangeText={setKey}
					placeholder="key"
				/>
				<TerminalInput
					value={value}
					onChangeText={setValue}
					placeholder="value"
				/>
				<TerminalButton
					label="Save"
					variant="active"
					onPress={() => void create()}
				/>
			</View>
		</View>
	)
}
