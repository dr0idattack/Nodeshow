# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Common Development Commands

- **Build**: `npm run build` - Compiles TypeScript to JavaScript in the `dist/` directory
- **Start**: `npm run start` - Builds and runs the Electron application
- **Lint**: `npx eslint src/**/*.ts` - Run ESLint on TypeScript source files
- **Typecheck**: `npx tsc --noEmit` - Type check without emitting files

## Using Gemini CLI for Large Codebase Analysis

When analyzing large codebases or multiple files that might exceed context limits, use the Gemini CLI with its massive context window. Use `gemini -p` to leverage Google Gemini's large context capacity.

### File and Directory Inclusion Syntax

Use the `@` syntax to include files and directories in your Gemini prompts. The paths should be relative to WHERE you run the gemini command:

**Examples:**
- Single file analysis: `gemini -p "@src/main.ts Explain this file's purpose and structure"`
- Multiple files: `gemini -p "@package.json @src/main.ts Analyze the dependencies used in the code"`
- Entire directory: `gemini -p "@src/ Summarize the architecture of this codebase"`
- Multiple directories: `gemini -p "@src/ @config/ Analyze the lighting configuration system"`
- Current directory: `gemini -p "@./ Give me an overview of this entire project"`
- Or use --all_files flag: `gemini --all_files -p "Analyze the project structure and dependencies"`

### Implementation Verification Examples

- Check feature implementation: `gemini -p "@src/ @config/ Has audio-reactive beat detection been implemented? Show the relevant files"`
- Verify DMX control: `gemini -p "@src/dmx/ @src/engine/ Is proper DMX512 light control implemented? List all light effect functions"`
- Check audio processing: `gemini -p "@src/audio/ Are frequency band separation and RMS analysis implemented? Show the audio pipeline"`
- Verify configuration system: `gemini -p "@config/ @src/managers/ Is JSON-based configuration fully implemented for lights and songs?"`

### When to Use Gemini CLI

Use `gemini -p` when:
- Analyzing entire codebases or large directories
- Comparing multiple large files
- Need to understand project-wide patterns or architecture
- Current context window is insufficient for the task
- Working with files totaling more than 100KB
- Verifying if specific features, patterns, or security measures are implemented
- Checking for the presence of certain coding patterns across the entire codebase

**Important Notes:**
- Paths in @ syntax are relative to your current working directory when invoking gemini
- The CLI will include file contents directly in the context
- No need for --yolo flag for read-only analysis
- Gemini's context window can handle entire codebases that would overflow Claude's context
- When checking implementations, be specific about what you're looking for to get accurate results

## Project Architecture

This is a Node.js/TypeScript Electron application for audio-reactive light show control. The architecture follows a modular controller pattern:

### Core Components

- **AudioAnalyzer** (`src/audio/AudioAnalyzer.ts`): Real-time audio processing using naudiodon and essentia.js. Handles audio capture, RMS level calculation, and music characteristic analysis (tempo, energy, frequency bands, beat detection).

- **LightShowEngine** (`src/engine/LightShowEngine.ts`): Core lighting effects engine. Groups lights into wash/par/accent categories based on keywords, manages lighting effects and state transitions with configurable fade durations.

- **DMXController** (`src/dmx/DMXController.ts`): Hardware interface for DMX512 lighting control via USB serial interfaces.

- **VideoController** (`src/video/VideoController.ts`): Video playback management for synchronized visual displays.

- **ColorEngine** (`src/engine/ColorEngine.ts`): Color palette and music-reactive color generation system.

- **ConfigManager** (`src/managers/ConfigManager.ts`): JSON configuration file management for lights, songs, and system settings.

### Configuration System

The application uses JSON-based configuration stored in `config/`:

- `config/lights.json`: DMX light definitions and channel mappings
- `config/songs.json`: Song library with lighting settings and video assignments
- `config/settings.json`: System preferences including audio devices, DMX ports, and UI settings

### Key Technologies

- **Audio Processing**: naudiodon for cross-platform audio I/O, essentia.js for music analysis
- **DMX Control**: Custom DMX512 implementation via serial communication
- **Type Definitions**: Custom type declarations in `src/types/` for external libraries
- **Build System**: TypeScript compilation to `dist/` with Electron as the runtime

### Architecture Patterns

- **Controller Registry**: Modular component system with dependency injection
- **Deque-based Audio Pipeline**: Uses `@blakeembrey/deque` for real-time audio buffer management
- **Effect System**: Pluggable lighting effects with standardized interfaces
- **Light Grouping**: Automatic categorization of lights by type (wash/par/accent) based on naming conventions

### Audio-Reactive System

The system processes audio in real-time through:
1. Audio capture via naudiodon with configurable sample rates and chunk sizes
2. RMS level analysis for volume-based lighting intensity
3. Frequency band separation for different light group responses
4. Beat detection and tempo analysis (placeholder implementation)
5. Music characteristic extraction feeding into lighting effects

### Development Notes

- Main entry point: `src/main.ts` - Standard Electron main process
- Preload script: `src/preload.js` - Bridge between main and renderer processes
- TypeScript configuration supports ES2020 with Node.js modules
- ESLint configured with TypeScript and Prettier integration