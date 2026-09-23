import {useEffect, useMemo, useRef, useState} from 'react'
import {
	ChatClient,
	type ConnectionStatus,
	type DiscoveredModels,
	type MemoryFact,
	type Settings,
	createMemory,
	deleteMemory,
	fetchMemories,
	fetchModels,
	fetchUsage,
	loadSettings,
	saveSettings,
} from './api.js'

type Tab = 'chat' | 'memories' | 'models' | 'usage' | 'settings'

interface ChatMsg {
	id: string
	role: 'user' | 'buddy'
	text: string
}

export function App() {
	const [tab, setTab] = useState<Tab>('chat')
	const [settings, setSettings] = useState<Settings>(() => loadSettings())
	const [draftSettings, setDraftSettings] = useState<Settings>(settings)
	const [status, setStatus] = useState<ConnectionStatus>('disconnected')
	const [messages, setMessages] = useState<ChatMsg[]>([])
	const [input, setInput] = useState('')
	const [error, setError] = useState<string | null>(null)
	const [models, setModels] = useState<DiscoveredModels[]>([])
	const [facts, setFacts] = useState<MemoryFact[]>([])
	const [memoryQ, setMemoryQ] = useState('')
	const [newFact, setNewFact] = useState({
		category: 'general',
		key: '',
		value: '',
	})
	const [usage, setUsage] = useState<
		{
			provider: string
			model: string
			tokens_in: number
			tokens_out: number
			request_count: number
			date_bucket: string
		}[]
	>([])
	const logRef = useRef<HTMLDivElement>(null)
	const clientRef = useRef<ChatClient | null>(null)

	const statusClass = useMemo(() => {
		if (status === 'connected') return 'status connected'
		if (status === 'error') return 'status error'
		return 'status'
	}, [status])

	useEffect(() => {
		const client = new ChatClient(
			settings,
			text => {
				setMessages(prev => [
					...prev,
					{id: crypto.randomUUID(), role: 'buddy', text},
				])
			},
			setStatus,
		)
		clientRef.current = client
		if (settings.secret) client.connect()
		return () => client.disconnect()
	}, [settings])

	useEffect(() => {
		logRef.current?.scrollTo({top: logRef.current.scrollHeight})
	}, [messages])

	function persistSettings(): void {
		saveSettings(draftSettings)
		setSettings(draftSettings)
		setError(null)
	}

	function send(): void {
		const text = input.trim()
		if (!text) return
		setMessages(prev => [
			...prev,
			{id: crypto.randomUUID(), role: 'user', text},
		])
		clientRef.current?.send(text)
		setInput('')
	}

	async function loadModels(): Promise<void> {
		try {
			setError(null)
			const data = await fetchModels(settings)
			setModels(data.providers)
		} catch (err) {
			setError(String(err))
		}
	}

	async function loadMemories(): Promise<void> {
		try {
			setError(null)
			const data = await fetchMemories(settings, memoryQ || undefined)
			setFacts(data.facts)
		} catch (err) {
			setError(String(err))
		}
	}

	async function loadUsage(): Promise<void> {
		try {
			setError(null)
			const data = await fetchUsage(settings)
			setUsage(data.stats)
		} catch (err) {
			setError(String(err))
		}
	}

	useEffect(() => {
		if (tab === 'models') void loadModels()
		if (tab === 'memories') void loadMemories()
		if (tab === 'usage') void loadUsage()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [tab, settings])

	return (
		<div className="app">
			<header className="topbar">
				<span className="brand">buddy-agent</span>
				<nav className="nav">
					{(['chat', 'memories', 'models', 'usage', 'settings'] as Tab[]).map(
						t => (
							<button
								key={t}
								type="button"
								className={tab === t ? 'active' : ''}
								onClick={() => setTab(t)}
							>
								{t}
							</button>
						),
					)}
				</nav>
				<span className={statusClass}>◆ {status}</span>
			</header>

			<main className="main">
				{error ? <div className="panel err">{error}</div> : null}

				{tab === 'chat' ? (
					<section className="panel">
						<div
							className="chat-log"
							ref={logRef}
						>
							{messages.length === 0 ? (
								<div className="muted diamond">
									awaiting input — same WS path as CLI
								</div>
							) : null}
							{messages.map(m => (
								<div
									key={m.id}
									className={`msg ${m.role}`}
								>
									<span className="meta">{m.role === 'user' ? '>' : '◆'}</span>
									{m.text}
								</div>
							))}
						</div>
						<form
							className="composer"
							onSubmit={e => {
								e.preventDefault()
								send()
							}}
						>
							<input
								value={input}
								onChange={e => setInput(e.target.value)}
								placeholder="message or /model …"
								autoFocus
							/>
							<button type="submit">send</button>
						</form>
					</section>
				) : null}

				{tab === 'memories' ? (
					<section className="panel">
						<div className="row">
							<input
								value={memoryQ}
								onChange={e => setMemoryQ(e.target.value)}
								placeholder="search"
							/>
							<button
								type="button"
								onClick={() => void loadMemories()}
							>
								refresh
							</button>
						</div>
						<div className="row">
							<input
								placeholder="category"
								value={newFact.category}
								onChange={e =>
									setNewFact(f => ({...f, category: e.target.value}))
								}
							/>
							<input
								placeholder="key"
								value={newFact.key}
								onChange={e => setNewFact(f => ({...f, key: e.target.value}))}
							/>
							<input
								placeholder="value"
								value={newFact.value}
								onChange={e => setNewFact(f => ({...f, value: e.target.value}))}
							/>
							<button
								type="button"
								onClick={() => {
									void createMemory(settings, newFact)
										.then(() => loadMemories())
										.catch(err => setError(String(err)))
								}}
							>
								add
							</button>
						</div>
						<ul className="list">
							{facts.map(f => (
								<li key={f.id}>
									<span>
										<span className="diamond" />
										<span style={{color: 'var(--cyan)'}}>
											{f.category}
										</span>{' '}
										{f.key} = {f.value}
									</span>
									<button
										type="button"
										onClick={() => {
											void deleteMemory(settings, f.id)
												.then(() => loadMemories())
												.catch(err => setError(String(err)))
										}}
									>
										del
									</button>
								</li>
							))}
						</ul>
					</section>
				) : null}

				{tab === 'models' ? (
					<section className="panel">
						<div className="row">
							<button
								type="button"
								onClick={() => void loadModels()}
							>
								refresh live
							</button>
						</div>
						<ul className="list">
							{models.map(p => (
								<li key={p.provider}>
									<span>
										<span className="diamond" />
										<span style={{color: 'var(--yellow)'}}>{p.provider}</span> [
										{p.source}] — {p.models.slice(0, 12).join(', ')}
										{p.models.length > 12 ? ` (+${p.models.length - 12})` : ''}
									</span>
								</li>
							))}
						</ul>
					</section>
				) : null}

				{tab === 'usage' ? (
					<section className="panel">
						<ul className="list">
							{usage.map(u => (
								<li key={`${u.date_bucket}-${u.provider}-${u.model}`}>
									<span className="diamond" />
									{u.date_bucket} ◆ {u.provider}/{u.model} ◆ req=
									{u.request_count} in={u.tokens_in} out={u.tokens_out}
								</li>
							))}
						</ul>
					</section>
				) : null}

				{tab === 'settings' ? (
					<section className="panel">
						<div className="grid-form">
							<label>
								worker URL
								<input
									value={draftSettings.workerUrl}
									onChange={e =>
										setDraftSettings(s => ({
											...s,
											workerUrl: e.target.value,
										}))
									}
								/>
							</label>
							<label>
								CLI_SECRET
								<input
									type="password"
									value={draftSettings.secret}
									onChange={e =>
										setDraftSettings(s => ({...s, secret: e.target.value}))
									}
								/>
							</label>
							<label>
								user / agent id
								<input
									value={draftSettings.userId}
									onChange={e =>
										setDraftSettings(s => ({...s, userId: e.target.value}))
									}
								/>
							</label>
							<button
								type="button"
								onClick={persistSettings}
							>
								save &amp; reconnect
							</button>
						</div>
					</section>
				) : null}
			</main>
		</div>
	)
}
