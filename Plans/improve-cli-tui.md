# Plan: Improve @buddy/cli TUI

The goal is to make the CLI TUI more responsive and feature-rich by adding a Command Palette (Ctrl+P), improving message navigation, and adding keyboard shortcuts for a more efficient workflow.

## Objectives

1.  **Implement Command Palette (Ctrl+P)**: A searchable overlay for executing commands.
2.  **Add Keyboard Shortcuts**: Ctrl+L (Clear), PageUp/PageDown (Scroll), and Tab (Focus).
3.  **Enhance Navigation**: Scrollable message history with visual indicators.
4.  **Refactor TUI Layout**: Add a sidebar for platform status and improve responsiveness.

## Key Files & Context

- `packages/cli/src/tui.tsx`: Main UI component.
- `packages/cli/src/commands/registry.ts`: Command management.
- `packages/cli/src/components/hud.tsx`: System metrics display.
- `packages/cli/src/client.ts`: Client state and Telegram sync.

## Implementation Steps

### Phase 1: State & Navigation Improvements

1.  **Add State Variables in `App`**:
    - `isMenuOpen`: To toggle the Command Palette.
    - `menuSearch`: For filtering commands in the palette.
    - `menuIndex`: For selecting commands with arrow keys.
    - `scrollOffset`: For message history navigation.
    - `focusedElement`: For Tab-based navigation ('input' | 'messages' | 'sidebar').
2.  **Update `useInput` Hook**:
    - Add `Ctrl+P` handler to open/close the Command Palette.
    - Add `Ctrl+L` handler to clear message history (calls `setMessages([])`).
    - Add `PageUp`/`PageDown` handlers to adjust `scrollOffset`.
    - Add `Tab`/`Shift+Tab` handlers to cycle focus.
    - Add `Escape` handler to close the menu.

### Phase 2: Command Palette Overlay

1.  **Create `CommandPalette` Component**:
    - Overlay `Box` with absolute positioning.
    - Search field (uses `menuSearch`).
    - List of filtered commands from `commandRegistry`.
    - Highlighting for `menuIndex`.
2.  **Integrate Palette in `App`**:
    - Render palette when `isMenuOpen` is true.
    - Ensure input is routed to the palette when open.

### Phase 3: Layout & Responsive Enhancements

1.  **Refactor Main Layout**:
    - Introduce a sidebar for "Platforms" status (moving Telegram sync status there).
    - Make the message area scroll-aware (showing only a slice based on `scrollOffset`).
    - Add a "Scrolling..." indicator when `scrollOffset > 0`.
2.  **Focus Management**:
    - Highlight the border of the focused element.
    - Ensure `TextInput` is only active when `focusedElement === 'input'`.

### Phase 4: Verification & Testing

1.  **Manual Test**: Run `bun run --filter @buddy/cli start` and verify:
    - `Ctrl+P` opens the menu and search works.
    - `Ctrl+L` clears the messages.
    - `PageUp`/`PageDown` scrolls through long history.
    - `Tab` switches focus between sidebar, messages, and input.
    - Commands executed from the palette work as expected.

## Verification

- [ ] Build `@buddy/cli` successfully.
- [ ] `Ctrl+P` opens command palette.
- [ ] `Ctrl+L` clears messages.
- [ ] `PageUp`/`PageDown` scrolls history.
- [ ] `Tab` cycles focus.
- [ ] Commands can be executed from the palette.
