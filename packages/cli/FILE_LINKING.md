# @ File Linking Implementation

## Overview

The CLI now supports referencing files using the `@` syntax. Users can include file contents in their messages by typing `@path/to/file`.

## Features Implemented

### 1. Configuration

- Added `maxFileSize` to `CliConfig` (default: 1MB)
- CLI argument: `--max-file-size <bytes>`
- Environment variable: `BUDDY_MAX_FILE_SIZE`

### 2. File Resolution (`packages/cli/src/file-resolver.ts`)

- **Path resolution**: Supports both relative and absolute paths
- **File detection**: Automatically detects text vs binary files
- **Binary encoding**: Binary files are encoded as base64
- **Size limits**: Enforces configurable file size limits
- **Error handling**: Warns on errors but continues with successful files

### 3. Text File Extensions

The following extensions are treated as text files:

- Code: `.js`, `.jsx`, `.ts`, `.tsx`, `.py`, `.rb`, `.go`, `.rs`, `.java`, `.kt`, `.swift`, `.c`, `.cpp`, `.h`, `.hpp`, `.cs`, `.php`
- Web: `.html`, `.css`, `.scss`, `.json`, `.xml`, `.graphql`, `.gql`, `.graphqls`, `.proto`
- Config: `.yaml`, `.yml`, `.toml`, `.ini`, `.cfg`, `.conf`, `.env`, `.gitignore`, `.dockerignore`, `.editorconfig`, `.eslintrc`, `.prettierrc`, `.tsconfig`
- Scripts: `.sh`, `.bash`, `.zsh`, `.fish`, `.ps1`
- Docs: `.txt`, `.md`

### 4. Message Format

Files are expanded in messages with clear markers:

**Text files:**

```
--- @path/to/file.ts ---
[content]
--- end ---
```

**Binary files:**

```
--- @path/to/image.png (binary, base64) ---
[base64-encoded content]
--- end ---
```

**Failed files:**

```
[⚠️ Failed to load @missing.txt: File not found]
```

### 5. Configuration Command

New `/config` command to view configuration:

```
/config                    # Show all config
/config get maxFileSize    # Get specific value
/config set maxFileSize 5242880  # Show how to change
```

## Usage Examples

### Basic Usage

```
> Help me understand @src/index.ts
```

### Multiple Files

```
> Review @src/index.ts @src/utils.ts and suggest improvements
```

### Absolute Paths

```
> Check @/Users/user/project/config.json
```

### Binary Files

```
> What's in @image.png?
```

### Mixed with Errors

```
> Look at @existing.ts and @missing.txt
```

Output:

```
⚠️ Failed to load @missing.txt: File not found
⚠️ Loaded 2 file(s) (2.3 KB total)
```

## Configuration

### Set File Size Limit

```bash
# CLI argument
buddy-agent --max-file-size 5242880

# Environment variable
export BUDDY_MAX_FILE_SIZE=5242880

# In .env file
BUDDY_MAX_FILE_SIZE=5242880
```

### View Current Configuration

```
> /config
```

## Error Handling

The following errors are handled gracefully:

- **File not found**: Warning shown, file skipped
- **Permission denied**: Warning shown, file skipped
- **File too large**: Warning shown, file skipped
- **Not a file**: Warning shown, file skipped
- **Directory instead of file**: Warning shown, file skipped

## Implementation Details

### Files Modified

1. `packages/cli/src/config.ts` - Added `maxFileSize` configuration
2. `packages/cli/src/tui.tsx` - Integrated file expansion into message flow
3. `packages/cli/src/commands/builtins/index.ts` - Added config command
4. `packages/cli/src/commands/builtins/config.ts` - New config command

### Files Created

1. `packages/cli/src/file-resolver.ts` - Core file resolution logic

### Key Functions

- `parseFileReferences(text: string)` - Extract `@` references from text
- `resolveFileReference(ref: string, maxSize: number)` - Resolve and read a single file
- `expandFileReferences(text: string, maxSize: number)` - Expand all references in text
- `formatBytes(bytes: number)` - Format bytes as human-readable string

## Testing

The implementation has been tested with:

- ✅ Relative paths
- ✅ Absolute paths
- ✅ Multiple files in one message
- ✅ Text files
- ✅ Binary files
- ✅ Non-existent files
- ✅ Size limit enforcement
- ✅ Error handling

## Future Enhancements (Optional)

- Glob pattern support: `@src/**/*.ts`
- File exclusion patterns
- File type filtering
- Line number ranges: `@file.ts:10-20`
- File preview before sending
- File watching/reloading
