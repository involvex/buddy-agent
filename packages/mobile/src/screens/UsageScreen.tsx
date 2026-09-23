import React, {useCallback, useEffect, useState} from 'react'
import {FlatList, RefreshControl, Text, View} from 'react-native'

import {ApiError} from '../api'
import {DiamondLabel} from '../components/DiamondLabel'
import {TerminalButton} from '../components/TerminalButton'
import {useApp} from '../context/AppContext'
import {bodyStyle, colors, panelStyle, screenStyle, spacing} from '../theme'
import type {D1UsageStat} from '../types'

export function UsageScreen(): React.JSX.Element {
	const {api, effectiveUserId} = useApp()
	const [stats, setStats] = useState<D1UsageStat[]>([])
	const [loading, setLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)

	const load = useCallback(async () => {
		if (!api) {
			setError('Configure worker URL + secret')
			return
		}
		setLoading(true)
		setError(null)
		try {
			const res = await api.getUsage(effectiveUserId)
			setStats(res.stats)
		} catch (err) {
			setError(err instanceof ApiError ? err.message : String(err))
		} finally {
			setLoading(false)
		}
	}, [api, effectiveUserId])

	useEffect(() => {
		void load()
	}, [load])

	return (
		<View style={screenStyle}>
			<View style={{padding: spacing.md, gap: spacing.sm}}>
				<DiamondLabel>GET /api/usage</DiamondLabel>
				<Text style={[bodyStyle, {color: colors.cyan}]}>{effectiveUserId}</Text>
				<TerminalButton
					label="REFRESH"
					onPress={() => void load()}
				/>
				{error ? (
					<Text style={[bodyStyle, {color: colors.red}]}>{error}</Text>
				) : null}
			</View>
			<FlatList
				data={stats}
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
							{item.provider} / {item.model}
						</Text>
						<Text style={bodyStyle}>task: {item.task_type}</Text>
						<Text style={bodyStyle}>
							in:{item.tokens_in} out:{item.tokens_out} req:{item.request_count}
						</Text>
						<Text style={[bodyStyle, {color: colors.textMuted, fontSize: 11}]}>
							{item.date_bucket}
						</Text>
					</View>
				)}
				ListEmptyComponent={
					!loading ? (
						<Text style={[bodyStyle, {color: colors.textMuted}]}>
							No usage rows
						</Text>
					) : null
				}
			/>
		</View>
	)
}
