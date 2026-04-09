import React, { useState, useEffect, useCallback } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import TextInput from 'ink-text-input';
import { BuddyClient, type ChatMessage, type ConnectionStatus } from './client.js';
import { type CliConfig } from './config.js';

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

function useSpinner(active: boolean): string {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setFrame((f) => (f + 1) % SPINNER_FRAMES.length), 80);
    return () => clearInterval(id);
  }, [active]);
  return SPINNER_FRAMES[frame] ?? '⠋';
}

const LOCAL_COMMANDS = new Set(['/help', '/exit', '/quit', '/clear']);

const HELP_TEXT = `
Available local commands:
  /help      Show this help
  /clear     Clear message history
  /exit      Disconnect and exit

Slash commands passed to Buddy:
  /use <provider>   Switch AI provider (kilo, gemini, copilot, opencode)
  /memory           Show remembered facts
  /remember <fact>  Remember something
  /forget <fact>    Forget a fact
  /stats            Show usage stats
  /remind <when> <msg>  Set a reminder
`.trim();

function statusDot(status: ConnectionStatus): string {
  switch (status) {
    case 'connected': return '● connected';
    case 'connecting': return '○ connecting…';
    case 'disconnected': return '○ reconnecting…';
    case 'error': return '✕ error';
  }
}

function statusColor(status: ConnectionStatus): string {
  switch (status) {
    case 'connected': return 'green';
    case 'connecting': return 'yellow';
    case 'disconnected': return 'yellow';
    case 'error': return 'red';
  }
}

interface AppProps {
  config: CliConfig;
}

export function App({ config }: AppProps): React.ReactElement {
  const { exit } = useApp();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [waiting, setWaiting] = useState(false);
  const spinnerFrame = useSpinner(waiting);
  const [client] = useState(() =>
    new BuddyClient({
      workerUrl: config.workerUrl,
      userId: config.userId,
      secret: config.secret,
      onMessage: (msg) => {
        setMessages((prev) => [...prev, msg]);
        setWaiting(false);
      },
      onStatus: (s) => setStatus(s),
    })
  );

  useEffect(() => {
    client.connect();
    return () => client.disconnect();
  }, [client]);

  useInput((_, key) => {
    if (key.ctrl && key.escape) {
      client.disconnect();
      exit();
    }
  });

  const handleSubmit = useCallback((value: string) => {
    const text = value.trim();
    setInput('');
    if (!text) return;

    if (text === '/exit' || text === '/quit') {
      client.disconnect();
      exit();
      return;
    }

    if (text === '/clear') {
      setMessages([]);
      return;
    }

    if (text === '/help') {
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'buddy', text: HELP_TEXT, timestamp: Date.now() }]);
      return;
    }

    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', text, timestamp: Date.now() }]);

    if (!LOCAL_COMMANDS.has(text)) {
      setWaiting(true);
      client.send(text);
    }
  }, [client, exit]);

  const visibleMessages = messages.slice(-20);

  return (
    <Box flexDirection="column" width="100%">
      {/* Header */}
      <Box borderStyle="round" borderColor="cyan" paddingX={1}>
        <Text bold color="cyan">buddy-agent</Text>
        <Text>  •  cli:{config.userId}  •  </Text>
        <Text color={statusColor(status)}>{statusDot(status)}</Text>
      </Box>

      {/* Message area */}
      <Box flexDirection="column" paddingX={2} paddingY={1} flexGrow={1}>
        {visibleMessages.length === 0 && (
          <Text dimColor>Type a message to start chatting. Use /help for commands.</Text>
        )}
        {visibleMessages.map((msg, i) => (
          <Box key={msg.id} flexDirection="column" marginBottom={1}>
            <Text bold color={msg.role === 'user' ? 'blue' : 'green'}>
              [{msg.role === 'user' ? 'you' : 'buddy'}]
            </Text>
            <Text>{msg.text}</Text>
          </Box>
        ))}
        {waiting && (
          <Box>
            <Text color="yellow">{spinnerFrame} Thinking…</Text>
          </Box>
        )}
      </Box>

      {/* Input */}
      <Box borderStyle="round" borderColor="gray" paddingX={1}>
        <Text color="gray">&gt; </Text>
        <TextInput
          value={input}
          onChange={setInput}
          onSubmit={handleSubmit}
          placeholder="Message Buddy…"
        />
      </Box>
    </Box>
  );
}
