import React, {useCallback, useEffect, useState} from 'react'
import {Alert, FlatList, RefreshControl, Text, View} from 'react-native'

import {ApiError} from '../api'
import {DiamondLabel} from '../components/DiamondLabel'
import {TerminalButton} from '../components/TerminalButton'
import {TerminalInput} from '../components/TerminalInput'
import {useApp} from '../context/AppContext'
import {bodyStyle, colors, panelStyle, screenStyle, spacing} from '../theme'
import type {D1UserFact} from '../types'

export function MemoriesScreen(): React.JSX.Element {
	const {api, effectiveUserId} = useApp()
	const [facts, setFacts] = useState<D1UserFact[]>([])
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

	return (
		<View style={screenStyle}>
			<View style={{padding: spacing.md, gap: spacing.sm}}>
				<DiamondLabel>{`user: ${effectiveUserId}`}</DiamondLabel>
				<TerminalInput
					value={query}
					onChangeText={setQuery}
					placeholder="search..."
					onSubmitEditing={() => void load()}
				/>
				<TerminalButton
					label="REFRESH"
					onPress={() => void load()}
				/>
				{error ? (
					<Text style={[bodyStyle, {color: colors.red}]}>{error}</Text>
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
						<TerminalButton
							label="DELETE"
							variant="danger"
							style={{marginTop: spacing.sm}}
							onPress={() => deleteFact(item)}
						/>
					</View>
				)}
				ListEmptyComponent={
					!loading ? (
						<Text style={[bodyStyle, {color: colors.textMuted}]}>
							No memories
						</Text>
					) : null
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
					label="SAVE"
					variant="active"
					onPress={() => void create()}
				/>
			</View>
		</View>
	)
}
