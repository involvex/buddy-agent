/** Telegram Bot API command menu entries (setMyCommands). */
export interface TelegramBotCommand {
	command: string
	description: string
}

export const TELEGRAM_BOT_COMMANDS: readonly TelegramBotCommand[] = [
	{command: 'start', description: 'Welcome and command list'},
	{command: 'help', description: 'Show all commands'},
	{command: 'new', description: 'Start a fresh conversation'},
	{command: 'provider', description: 'Show or set AI provider'},
	{command: 'model', description: 'Show or set model for provider'},
	{command: 'use', description: 'Set AI provider (alias)'},
	{command: 'quality', description: 'Set quality: max or normal'},
	{command: 'budget', description: 'Set budget: tight or normal'},
	{command: 'memory', description: 'List recent memories'},
	{command: 'stats', description: 'Usage statistics'},
	{command: 'search', description: 'Live web search'},
	{command: 'remind', description: 'Set a reminder'},
	{command: 'remember', description: 'Store a fact in memory'},
	{command: 'forget', description: 'Forget a topic or all'},
	{command: 'timezone', description: 'Show or set timezone'},
	{command: 'link', description: 'Link another platform identity'},
	{command: 'ping', description: 'Check bot connectivity'},
]
