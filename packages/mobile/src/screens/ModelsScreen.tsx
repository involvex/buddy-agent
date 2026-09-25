import React, {useCallback, useEffect, useMemo, useState} from 'react'
import {Alert, Pressable, ScrollView, Text, View} from 'react-native'

import {ApiError} from '../api'
import {DiamondLabel} from '../components/DiamondLabel'
import {TerminalButton} from '../components/TerminalButton'
import {TerminalInput} from '../components/TerminalInput'
import {useApp} from '../context/AppContext'
import {
	formatHfDownloads,
	listHfGgufFiles,
	searchHfGgufModels,
	type HfGgufFile,
	type HfModelHit,
} from '../huggingface'
import {
	downloadGgufModel,
	formatBytes,
	getLocalModelInfo,
	isLocalLlmAvailable,
	isModelLoaded,
	loadLocalModel,
	pickAndImportGguf,
	subscribeModelLoadState,
	unloadLocalModel,
	type DownloadProgress,
} from '../local-llm'
import {
	bodyStyle,
	colors,
	panelStyle,
	radius,
	screenStyle,
	spacing,
} from '../theme'
import type {FavoriteModel, ModelMode, ProviderId} from '../types'
import {
	favoriteKey,
	isFavorite,
	pushRecentModel,
	type DiscoveredModels,
} from '../types'

const PROVIDERS: ProviderId[] = [
	'gemini',
	'kilo',
	'copilot',
	'opencode',
	'nvidia',
]

export function ModelsScreen(): React.JSX.Element {
	const {api, settings, updateSettings, wire} = useApp()
	const [providers, setProviders] = useState<DiscoveredModels[]>([])
	const [error, setError] = useState<string | null>(null)
	const [downloading, setDownloading] = useState(false)
	const [importing, setImporting] = useState(false)
	const [loadingModel, setLoadingModel] = useState(false)
	const [progress, setProgress] = useState<DownloadProgress | null>(null)
	const [importStatus, setImportStatus] = useState<string | null>(null)
	const [modelOnDisk, setModelOnDisk] = useState(false)
	const [modelSize, setModelSize] = useState<number | null>(null)
	const [modelLoaded, setModelLoaded] = useState(false)
	const [ggufUrl, setGgufUrl] = useState(settings.ggufUrl)
	const [searchQuery, setSearchQuery] = useState('')
	const [providerFilter, setProviderFilter] = useState<'all' | ProviderId>(
		'all',
	)
	const [hfQuery, setHfQuery] = useState('instruct q4_k_m')
	const [hfSearching, setHfSearching] = useState(false)
	const [hfHits, setHfHits] = useState<HfModelHit[]>([])
	const [hfFiles, setHfFiles] = useState<HfGgufFile[]>([])
	const [hfRepo, setHfRepo] = useState<string | null>(null)
	const [hfError, setHfError] = useState<string | null>(null)

	useEffect(() => {
		setGgufUrl(settings.ggufUrl)
	}, [settings.ggufUrl])

	const favorites = settings.favoriteModels ?? []
	const searchNorm = searchQuery.trim().toLowerCase()

	const filteredByProvider = useMemo(() => {
		return PROVIDERS.filter(
			pid => providerFilter === 'all' || providerFilter === pid,
		).map(pid => {
			const block = providers.find(p => p.provider === pid)
			const all = block?.models ?? []
			const matched = searchNorm
				? all.filter(
						m =>
							m.toLowerCase().includes(searchNorm) || pid.includes(searchNorm),
					)
				: all
			return {pid, models: matched, total: all.length}
		})
	}, [providers, providerFilter, searchNorm])

	const matchCount = useMemo(
		() => filteredByProvider.reduce((n, b) => n + b.models.length, 0),
		[filteredByProvider],
	)

	const refreshDisk = useCallback(async () => {
		const info = await getLocalModelInfo(settings.localModelUri || undefined)
		setModelOnDisk(info.exists)
		setModelSize(info.sizeBytes)
		setModelLoaded(isModelLoaded())
	}, [settings.localModelUri])

	useEffect(() => {
		void refreshDisk()
	}, [refreshDisk])

	useEffect(() => {
		return subscribeModelLoadState(loaded => {
			setModelLoaded(loaded)
		})
	}, [])

	const loadModels = useCallback(async () => {
		if (!api) {
			setError(
				!settings.workerUrl
					? 'Set Worker URL in Settings'
					: !settings.cliSecret
						? 'Set CLI_SECRET in Settings (must match the worker)'
						: 'API client not ready',
			)
			return
		}
		setError(null)
		try {
			const res = await api.getModels()
			setProviders(res.providers)
		} catch (err) {
			if (err instanceof ApiError) {
				setError(
					`${err.message}${err.url ? `\n${err.url}` : ''}${
						settings.workerUrl ? `\nurl: ${settings.workerUrl}` : ''
					}`,
				)
			} else {
				setError(String(err))
			}
		}
	}, [api, settings.cliSecret, settings.workerUrl])

	useEffect(() => {
		void loadModels()
	}, [loadModels])

	const toggleFavorite = async (
		provider: ProviderId | 'local',
		model: string,
	) => {
		const next: FavoriteModel[] = isFavorite(favorites, provider, model)
			? favorites.filter(f => !(f.provider === provider && f.model === model))
			: [...favorites, {provider, model}]
		await updateSettings({favoriteModels: next})
	}

	const selectCloud = async (provider: ProviderId, model: string) => {
		await updateSettings({
			modelMode: settings.modelMode === 'hybrid' ? 'hybrid' : 'cloud',
			selectedProvider: provider,
			selectedModel: model,
			recentModels: pushRecentModel(settings.recentModels ?? [], {
				provider,
				model,
			}),
		})
	}

	const selectLocal = async () => {
		const name = settings.localModelName || 'local-gguf'
		await updateSettings({
			modelMode: settings.modelMode === 'hybrid' ? 'hybrid' : 'local',
			selectedProvider: 'local',
			selectedModel: name,
			recentModels: pushRecentModel(settings.recentModels ?? [], {
				provider: 'local',
				model: name,
			}),
		})
	}

	const setMode = async (modelMode: ModelMode) => {
		await updateSettings({modelMode})
	}

	const pinnedCloud = useMemo(() => {
		return favorites.filter(
			(f): f is FavoriteModel & {provider: ProviderId} =>
				f.provider !== 'local',
		)
	}, [favorites])

	const runPickImport = async () => {
		setImporting(true)
		setImportStatus(null)
		try {
			const imported = await pickAndImportGguf({
				onStatus: msg => setImportStatus(msg),
			})
			if (!imported) {
				setImportStatus(null)
				return
			}
			await updateSettings({
				localModelUri: imported.uri,
				localModelName: imported.name,
				modelMode: 'local',
				selectedProvider: 'local',
				selectedModel: imported.name,
			})
			await refreshDisk()
			Alert.alert(
				'Imported',
				`${imported.name} (${formatBytes(imported.sizeBytes)})\n\nTap Load with an Instruct GGUF (not mmproj). Uncensored chat GGUFs are supported.`,
			)
		} catch (err) {
			Alert.alert('Import failed', String(err))
		} finally {
			setImporting(false)
			setLoadingModel(false)
			setImportStatus(null)
			await refreshDisk()
		}
	}

	const runDownload = async () => {
		const url = ggufUrl.trim()
		if (!url) {
			Alert.alert('Enter a GGUF URL')
			return
		}
		setDownloading(true)
		setProgress(null)
		try {
			await updateSettings({ggufUrl: url})
			const uri = await downloadGgufModel(url, p => setProgress(p), {
				hfToken: settings.hfToken,
			})
			const name = uri.split('/').pop() || 'buddy-local.gguf'
			await updateSettings({
				localModelUri: uri,
				localModelName: name,
				modelMode: 'local',
				selectedProvider: 'local',
				selectedModel: name,
			})
			await refreshDisk()
			Alert.alert('Download complete', 'Tap Load to initialize the model.')
		} catch (err) {
			Alert.alert('Download failed', String(err))
		} finally {
			setDownloading(false)
		}
	}

	const runLoad = () => {
		Alert.alert(
			'Load on-device model?',
			'llama.rn can crash the whole app if the GGUF is too large or unsupported. Prefer a small Instruct Q4 (≤~800 MB). Continue?',
			[
				{text: 'Cancel', style: 'cancel'},
				{
					text: 'Load',
					style: 'destructive',
					onPress: () => {
						void (async () => {
							setLoadingModel(true)
							setImportStatus('Loading model…')
							try {
								const result = await loadLocalModel(
									settings.localModelUri || undefined,
									{
										onProgress: p =>
											setImportStatus(`Loading… ${Math.min(100, p)}%`),
									},
								)
								setModelLoaded(result.ok)
								if (result.ok) {
									Alert.alert('Loaded', settings.localModelName || result.path)
								} else {
									Alert.alert('Load failed', result.error)
								}
							} finally {
								setLoadingModel(false)
								setImportStatus(null)
								await refreshDisk()
							}
						})()
					},
				},
			],
		)
	}

	const runUnload = async () => {
		await unloadLocalModel()
		setModelLoaded(false)
	}

	const runHfSearch = async () => {
		setHfSearching(true)
		setHfError(null)
		setHfFiles([])
		setHfRepo(null)
		try {
			const hits = await searchHfGgufModels(
				hfQuery,
				settings.hfToken || undefined,
				20,
			)
			setHfHits(hits)
			if (hits.length === 0) {
				setHfError('No GGUF models found — try “qwen instruct” or “tinyllama”.')
			}
		} catch (err) {
			setHfHits([])
			setHfError(String(err))
		} finally {
			setHfSearching(false)
		}
	}

	const openHfRepo = async (repoId: string) => {
		setHfSearching(true)
		setHfError(null)
		setHfRepo(repoId)
		try {
			const files = await listHfGgufFiles(repoId, settings.hfToken || undefined)
			setHfFiles(files)
			if (files.length === 0) {
				setHfError('No chat GGUF files in this repo (mmproj-only skipped).')
			}
		} catch (err) {
			setHfFiles([])
			setHfError(String(err))
		} finally {
			setHfSearching(false)
		}
	}

	const pickHfFile = async (file: HfGgufFile) => {
		await updateSettings({ggufUrl: file.downloadUrl})
		setGgufUrl(file.downloadUrl)
		Alert.alert(
			'GGUF URL set',
			`${file.path}\n${formatBytes(file.size)}\n\nDownload now?`,
			[
				{text: 'Later', style: 'cancel'},
				{
					text: 'Download',
					onPress: () => {
						void (async () => {
							setDownloading(true)
							setProgress(null)
							try {
								const uri = await downloadGgufModel(
									file.downloadUrl,
									p => setProgress(p),
									{hfToken: settings.hfToken},
								)
								const name = file.path.split('/').pop() || 'buddy-local.gguf'
								await updateSettings({
									ggufUrl: file.downloadUrl,
									localModelUri: uri,
									localModelName: name,
									modelMode: 'local',
									selectedProvider: 'local',
									selectedModel: name,
								})
								await refreshDisk()
								Alert.alert('Download complete', 'Tap Load to initialize.')
							} catch (err) {
								Alert.alert('Download failed', String(err))
							} finally {
								setDownloading(false)
							}
						})()
					},
				},
			],
		)
	}

	const localAvailable = isLocalLlmAvailable()
	const busy = downloading || importing || loadingModel
	const localName = settings.localModelName || 'local-gguf'
	const localFav = isFavorite(favorites, 'local', localName)

	const renderModelRow = (
		provider: ProviderId,
		item: string,
		opts?: {compact?: boolean},
	) => {
		const selected =
			settings.modelMode === 'cloud' &&
			settings.selectedProvider === provider &&
			settings.selectedModel === item
		const fav = isFavorite(favorites, provider, item)
		return (
			<View
				key={`${provider}:${item}`}
				style={{
					flexDirection: 'row',
					alignItems: 'center',
					gap: spacing.xs,
					marginTop: spacing.xs,
				}}
			>
				<TerminalButton
					label={selected ? `✓ ${item}` : item}
					variant={selected ? 'active' : 'muted'}
					style={{flex: 1}}
					onPress={() => void selectCloud(provider, item)}
				/>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={fav ? 'Unpin favorite' : 'Pin favorite'}
					onPress={() => void toggleFavorite(provider, item)}
					style={{
						width: opts?.compact ? 40 : 44,
						height: 40,
						borderRadius: radius,
						borderWidth: 1,
						borderColor: fav ? colors.yellow : colors.border,
						backgroundColor: fav ? colors.activeYellowFill : colors.dimFill,
						alignItems: 'center',
						justifyContent: 'center',
					}}
				>
					<Text
						style={{
							color: fav ? colors.yellow : colors.textMuted,
							fontSize: 16,
						}}
					>
						{fav ? '★' : '☆'}
					</Text>
				</Pressable>
			</View>
		)
	}

	return (
		<ScrollView
			style={screenStyle}
			contentContainerStyle={{padding: spacing.md}}
		>
			<DiamondLabel>Routing</DiamondLabel>
			<View
				style={{
					flexDirection: 'row',
					gap: spacing.xs,
					marginBottom: spacing.md,
				}}
			>
				{(
					[
						['cloud', 'Cloud'],
						['local', 'Local'],
						['hybrid', 'Hybrid'],
					] as const
				).map(([id, label]) => (
					<TerminalButton
						key={id}
						label={label}
						variant={settings.modelMode === id ? 'active' : 'muted'}
						style={{flex: 1}}
						onPress={() => void setMode(id)}
					/>
				))}
			</View>
			<Text
				style={[
					bodyStyle,
					{color: colors.textMuted, fontSize: 11, marginBottom: spacing.md},
				]}
			>
				Hybrid uses local for short/easy prompts when loaded; otherwise cloud.
			</Text>

			<DiamondLabel>Favorites</DiamondLabel>
			{pinnedCloud.length === 0 && !localFav ? (
				<Text
					style={[
						bodyStyle,
						{color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm},
					]}
				>
					Tap ★ next to a model to pin it here.
				</Text>
			) : (
				<View style={{marginBottom: spacing.md, gap: spacing.xs}}>
					{localFav ? (
						<View style={{flexDirection: 'row', gap: spacing.xs}}>
							<TerminalButton
								label={
									settings.modelMode === 'local'
										? `✓ Local · ${localName}`
										: `Local · ${localName}`
								}
								variant={settings.modelMode === 'local' ? 'active' : 'muted'}
								style={{flex: 1}}
								disabled={!modelOnDisk}
								onPress={() => void selectLocal()}
							/>
							<Pressable
								onPress={() => void toggleFavorite('local', localName)}
								style={{
									width: 44,
									height: 40,
									borderRadius: radius,
									borderWidth: 1,
									borderColor: colors.yellow,
									backgroundColor: colors.activeYellowFill,
									alignItems: 'center',
									justifyContent: 'center',
								}}
							>
								<Text style={{color: colors.yellow, fontSize: 16}}>★</Text>
							</Pressable>
						</View>
					) : null}
					{pinnedCloud.map(f => renderModelRow(f.provider, f.model))}
				</View>
			)}

			{(settings.recentModels ?? []).length > 0 ? (
				<View style={{marginBottom: spacing.md}}>
					<DiamondLabel>Recent</DiamondLabel>
					{(settings.recentModels ?? []).map(f =>
						f.provider === 'local' ? (
							<View
								key={favoriteKey(f)}
								style={{
									flexDirection: 'row',
									gap: spacing.xs,
									marginTop: spacing.xs,
								}}
							>
								<TerminalButton
									label={
										settings.selectedProvider === 'local'
											? `✓ Local · ${f.model}`
											: `Local · ${f.model}`
									}
									variant={
										settings.selectedProvider === 'local' ? 'active' : 'muted'
									}
									style={{flex: 1}}
									disabled={!modelOnDisk}
									onPress={() => void selectLocal()}
								/>
							</View>
						) : (
							renderModelRow(f.provider, f.model)
						),
					)}
				</View>
			) : null}

			<DiamondLabel>Cloud models</DiamondLabel>
			{wire ? (
				<Text
					style={[
						bodyStyle,
						{
							fontSize: 12,
							color: wire.apiOk ? colors.success : colors.textMuted,
							marginBottom: spacing.xs,
						},
					]}
				>
					{wire.detail}
				</Text>
			) : null}
			<TerminalInput
				value={searchQuery}
				onChangeText={setSearchQuery}
				placeholder="Search models (e.g. gpt-5, gemini, qwen)…"
				autoCapitalize="none"
				autoCorrect={false}
				style={{marginTop: spacing.sm}}
			/>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				contentContainerStyle={{
					flexDirection: 'row',
					gap: spacing.xs,
					paddingVertical: spacing.sm,
				}}
			>
				{(['all', ...PROVIDERS] as const).map(id => {
					const active = providerFilter === id
					return (
						<Pressable
							key={id}
							onPress={() => setProviderFilter(id)}
							style={{
								borderWidth: 1,
								borderColor: active ? colors.primary : colors.border,
								backgroundColor: active ? colors.activeFill : colors.dimFill,
								borderRadius: radius,
								paddingHorizontal: spacing.md,
								paddingVertical: spacing.xs + 2,
							}}
						>
							<Text
								style={[
									bodyStyle,
									{
										fontSize: 12,
										fontWeight: active ? '700' : '500',
										color: active ? colors.primary : colors.textMuted,
									},
								]}
							>
								{id === 'all' ? 'All' : id}
							</Text>
						</Pressable>
					)
				})}
			</ScrollView>
			<View
				style={{
					flexDirection: 'row',
					alignItems: 'center',
					gap: spacing.sm,
					marginBottom: spacing.sm,
				}}
			>
				<TerminalButton
					label="Refresh"
					onPress={() => void loadModels()}
					style={{flex: 1}}
				/>
				{searchQuery.trim() || providerFilter !== 'all' ? (
					<TerminalButton
						label="Clear"
						variant="muted"
						onPress={() => {
							setSearchQuery('')
							setProviderFilter('all')
						}}
						style={{minWidth: 72}}
					/>
				) : null}
			</View>
			<Text
				style={[
					bodyStyle,
					{color: colors.textMuted, fontSize: 11, marginBottom: spacing.xs},
				]}
			>
				{matchCount} model{matchCount === 1 ? '' : 's'}
				{searchNorm ? ` matching “${searchQuery.trim()}”` : ''}
				{providerFilter !== 'all' ? ` · ${providerFilter}` : ''}
			</Text>
			{error ? (
				<Text style={[bodyStyle, {color: colors.red, fontSize: 13}]}>
					{error}
				</Text>
			) : null}

			{filteredByProvider.map(({pid, models, total}) => {
				const limit = searchNorm ? 80 : 40
				const shown = models.slice(0, limit)
				return (
					<View
						key={pid}
						style={{marginTop: spacing.md}}
					>
						<Text
							style={[
								bodyStyle,
								{color: colors.cyan, fontWeight: '700', fontSize: 13},
							]}
						>
							{pid}
							{total > 0 ? (
								<Text style={{color: colors.textMuted, fontWeight: '500'}}>
									{' '}
									({models.length}
									{searchNorm && models.length !== total ? ` / ${total}` : ''})
								</Text>
							) : null}
						</Text>
						{shown.length === 0 ? (
							<Text style={[bodyStyle, {color: colors.textMuted}]}>
								{total === 0 ? '—' : 'No matches'}
							</Text>
						) : (
							shown.map(item => renderModelRow(pid, item, {compact: true}))
						)}
						{models.length > limit ? (
							<Text
								style={[
									bodyStyle,
									{color: colors.textMuted, fontSize: 11, marginTop: 4},
								]}
							>
								Showing {limit} of {models.length} — refine search or pin
								favorites.
							</Text>
						) : null}
					</View>
				)
			})}

			<View
				style={{
					marginTop: spacing.xl,
					borderTopWidth: 1,
					borderColor: colors.border,
					paddingTop: spacing.md,
					gap: spacing.sm,
				}}
			>
				<DiamondLabel>Hugging Face GGUF browser</DiamondLabel>
				<Text style={[bodyStyle, {fontSize: 12, color: colors.textMuted}]}>
					Search Hub for GGUF chat models. Paste a token in Settings for gated
					repos. Prefer small Instruct Q4 for phones.
				</Text>
				<TerminalInput
					value={settings.hfToken ?? ''}
					onChangeText={t => void updateSettings({hfToken: t})}
					placeholder="hf_… token (optional, saved in Settings)"
					autoCapitalize="none"
					secureTextEntry
				/>
				<TerminalInput
					value={hfQuery}
					onChangeText={setHfQuery}
					placeholder="search: qwen instruct, tinyllama…"
					autoCapitalize="none"
				/>
				<TerminalButton
					label={hfSearching ? 'Searching…' : 'Search HF'}
					variant="primary"
					disabled={hfSearching || downloading}
					onPress={() => void runHfSearch()}
				/>
				{hfError ? (
					<Text style={[bodyStyle, {color: colors.red, fontSize: 12}]}>
						{hfError}
					</Text>
				) : null}
				{hfRepo ? (
					<Text style={[bodyStyle, {color: colors.cyan, fontSize: 12}]}>
						Repo: {hfRepo}
					</Text>
				) : null}
				{hfFiles.length > 0
					? hfFiles.slice(0, 12).map(file => (
							<Pressable
								key={`${file.repoId}/${file.path}`}
								onPress={() => void pickHfFile(file)}
								style={{
									borderWidth: 1,
									borderColor: colors.border,
									borderRadius: radius,
									padding: spacing.sm,
									backgroundColor: colors.dimFill,
									gap: 2,
								}}
							>
								<Text
									style={[
										bodyStyle,
										{color: colors.text, fontSize: 12, fontWeight: '700'},
									]}
									numberOfLines={2}
								>
									{file.path}
								</Text>
								<Text
									style={[bodyStyle, {color: colors.textMuted, fontSize: 11}]}
								>
									{formatBytes(file.size)} · tap to download
								</Text>
							</Pressable>
						))
					: hfHits.map(hit => (
							<Pressable
								key={hit.id}
								onPress={() => void openHfRepo(hit.id)}
								style={{
									borderWidth: 1,
									borderColor: colors.border,
									borderRadius: radius,
									padding: spacing.sm,
									backgroundColor: colors.dimFill,
									gap: 2,
								}}
							>
								<Text
									style={[
										bodyStyle,
										{color: colors.primary, fontSize: 12, fontWeight: '700'},
									]}
									numberOfLines={1}
								>
									{hit.id}
								</Text>
								<Text
									style={[bodyStyle, {color: colors.textMuted, fontSize: 11}]}
								>
									↓ {formatHfDownloads(hit.downloads)} · ♥ {hit.likes}
								</Text>
							</Pressable>
						))}
			</View>

			<View
				style={{
					marginTop: spacing.xl,
					borderTopWidth: 1,
					borderColor: colors.border,
					paddingTop: spacing.md,
					gap: spacing.sm,
				}}
			>
				<DiamondLabel>Local LLM</DiamondLabel>
				<Text style={[bodyStyle, {fontSize: 12, color: colors.textMuted}]}>
					Chat GGUFs work (including uncensored Instruct). mmproj-* files are
					vision adapters for multimodal models — they are not standalone LLMs,
					so they cannot be loaded alone.
					{localAvailable ? '' : ' Rebuild Android after adding llama.rn.'}
				</Text>
				<View
					style={[
						panelStyle,
						{
							borderColor: modelOnDisk ? colors.primary : colors.border,
							backgroundColor: modelOnDisk ? colors.activeFill : colors.dimFill,
							borderRadius: radius,
							gap: 4,
						},
					]}
				>
					<Text
						style={[
							bodyStyle,
							{
								color: modelOnDisk ? colors.primary : colors.yellow,
								fontSize: 13,
								fontWeight: '700',
							},
						]}
					>
						{modelOnDisk ? 'GGUF on device' : 'No local model'}
						{modelLoaded ? ' · in memory' : modelOnDisk ? ' · not loaded' : ''}
					</Text>
					{modelOnDisk && !modelLoaded ? (
						<Text style={[bodyStyle, {color: colors.yellow, fontSize: 12}]}>
							Imported only — tap Load before chat. Status updates when you
							return to Chat.
						</Text>
					) : null}
					<Text style={[bodyStyle, {color: colors.cyan, fontSize: 12}]}>
						{settings.localModelName || '(none)'} · {formatBytes(modelSize)}
					</Text>
					<Text
						style={[bodyStyle, {color: colors.textMuted, fontSize: 11}]}
						numberOfLines={2}
					>
						{settings.localModelUri || 'Pick a .gguf from Files'}
					</Text>
				</View>

				<View style={{flexDirection: 'row', gap: spacing.sm}}>
					<TerminalButton
						label={
							settings.selectedProvider === 'local'
								? 'Local model (selected)'
								: 'Use local model'
						}
						variant={
							settings.selectedProvider === 'local' ? 'active' : 'primary'
						}
						disabled={!modelOnDisk}
						onPress={() => void selectLocal()}
						style={{flex: 1}}
					/>
					<Pressable
						disabled={!modelOnDisk}
						onPress={() => void toggleFavorite('local', localName)}
						style={{
							width: 48,
							borderRadius: radius,
							borderWidth: 1,
							borderColor: localFav ? colors.yellow : colors.border,
							backgroundColor: localFav
								? colors.activeYellowFill
								: colors.dimFill,
							alignItems: 'center',
							justifyContent: 'center',
							opacity: modelOnDisk ? 1 : 0.4,
						}}
					>
						<Text
							style={{
								color: localFav ? colors.yellow : colors.textMuted,
								fontSize: 18,
							}}
						>
							{localFav ? '★' : '☆'}
						</Text>
					</Pressable>
				</View>

				<TerminalButton
					label={
						settings.localUncensored
							? 'Uncensored local prompt (on)'
							: 'Uncensored local prompt (off)'
					}
					variant={settings.localUncensored ? 'active' : 'muted'}
					onPress={() =>
						void updateSettings({localUncensored: !settings.localUncensored})
					}
				/>
				<Text style={[bodyStyle, {fontSize: 11, color: colors.textMuted}]}>
					On = softer Buddy system prompt for uncensored GGUFs. Off = standard
					Buddy brain. No cloud safety filter is applied on-device either way.
				</Text>

				<TerminalButton
					label={importing ? 'Importing…' : 'Pick GGUF from phone'}
					variant="active"
					disabled={busy}
					onPress={() => void runPickImport()}
				/>
				{importStatus ? (
					<Text style={[bodyStyle, {color: colors.cyan, fontSize: 12}]}>
						{importStatus}
					</Text>
				) : null}

				<View style={{flexDirection: 'row', gap: spacing.sm}}>
					<TerminalButton
						label={loadingModel ? 'Loading…' : 'Load'}
						disabled={busy || !modelOnDisk || !localAvailable}
						onPress={runLoad}
						style={{flex: 1}}
					/>
					<TerminalButton
						label="Unload"
						variant="muted"
						disabled={!modelLoaded}
						onPress={() => void runUnload()}
						style={{flex: 1}}
					/>
				</View>

				<Text
					style={[
						bodyStyle,
						{color: colors.textMuted, fontSize: 12, marginTop: spacing.sm},
					]}
				>
					Or download a small Instruct GGUF:
				</Text>
				<TerminalInput
					value={ggufUrl}
					onChangeText={setGgufUrl}
					placeholder="https://...gguf"
					autoCapitalize="none"
				/>
				{progress ? (
					<Text style={[bodyStyle, {color: colors.cyan}]}>
						{progress.percent}% ({formatBytes(progress.writtenBytes)})
					</Text>
				) : null}
				<TerminalButton
					label={downloading ? 'Downloading…' : 'Download GGUF'}
					variant={downloading ? 'muted' : 'primary'}
					disabled={busy}
					onPress={() => void runDownload()}
				/>
			</View>
		</ScrollView>
	)
}
