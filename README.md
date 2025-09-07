# PyZazz - Professional Audio-Reactive Light Show System

**Repository:** https://github.com/dr0idattack/PyZazz

A professional-grade cross-platform application for live musical performances, providing real-time audio-reactive lighting control, intelligent color management, and multi-display video projection.

## Latest Updates (December 2024)

### Major System Improvements
- **Seamless Mode Switching**: Eliminated fullscreen loss during visualization changes via canvas reuse technology
- **Instant Video Startup**: Fixed 60-second video delays - now starts in <1 second with optimized ffplay
- **Wild Wind-Driven Bubbles**: Complete bubbles rewrite with music-reactive wind physics and slower natural floating
- **Enhanced Waveform**: Reduced spinning frequency, persistent floating particles that pulse with bass
- **Multi-Monitor Fix**: Proper external display detection using screeninfo library
- **Race Condition Fixes**: Eliminated crashes during random mode switching with comprehensive null checks

### Previous Updates (September 2025)
- **Audio Alert Suppression**: Eliminated macOS system alert sounds during song transitions
- **Delayed Fullscreen Transitions**: Smooth visualization startup with 500ms delay before fullscreen  
- **Enhanced Random Visualization**: Fixed random mode to properly cycle through all visualization modes every 45 seconds
- **Random Colored Smoke Particles**: Added dynamic smoke effects with 40% random colors in waveform visualization
- **Improved Double-Click Experience**: Silent song switching without system alerts

### Previous Updates (August 23, 2025)

### Ultra-Responsive Lighting System
- **VeryReactive Enhancement**: Ultra-fast 0.15s fade duration (50% faster) for maximum PAR light responsiveness
- **Smooth Wash System**: Dedicated smooth pulse system with 0.60 fade speed and 6-unit step limits for seamless transitions
- **Enhanced Color Alternation**: Wash lights now automatically alternate between primary/secondary colors every 2-4 seconds
- **Intelligent Fade Logic**: Separate optimized fade speeds for wash lights (ultra-smooth) vs PAR lights (ultra-responsive)
- **Improved User Experience**: Gentle 30% minimum dimming for wash lights instead of complete darkness for better visual continuity

## Key Capabilities

-   **Real-time Audio Analysis**: Frequency band separation (bass, mid, treble) with beat detection.
-   **Ultra-Responsive Light Control**: PARs react to guitar/vocals with 0.15s ultra-fast fades in VeryReactive mode, wash lights respond to bass/drums with smooth 0.60 fade system.
-   **Advanced Visualization Engine**: 8 dynamic modes including waveform morphing into musical instruments and high-energy "Wild" mode.
-   **Enhanced Color System**: Dynamic color cycling with tempo-aware switching, secondary color support, and automatic wash light alternation every 2-4 seconds.
-   **Multi-Display Video**: Automatic video projection to an external display with robust fullscreen support using FFplay.
-   **Song Configuration**: Per-song lighting settings with primary/secondary color themes, video assignments, and custom sequence order.
-   **Live Performance Ready**: Seamless song switching without stopping the show, with persistent song lists.
-   **Simulator Mode**: Test and program shows without any physical DMX hardware connected.

##  Cross-Platform Setup

### Prerequisites

1.  **FFmpeg/FFplay**: Required for video playback (cross-platform)
    - **macOS**: Install via Homebrew: `brew install ffmpeg`
    - **Linux**: Install via package manager: `sudo apt install ffmpeg` (Ubuntu/Debian)
    - **Windows**: Download from https://ffmpeg.org/download.html
2.  **Package Manager** (macOS): If Homebrew not installed, open Terminal and run:
    ```bash
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    ```
3.  **Microphone Permissions**: The application needs access to your microphone for audio analysis. You will be prompted to grant permission the first time you run it. If you miss the prompt, you can grant access in:
    `System Settings` → `Privacy & Security` → `Microphone`.

### Installation

#### Quick Setup (Recommended)

1.  **Clone the repository:**
    ```bash
    git clone https://github.com/dr0idattack/PyZazz.git
    cd PyZazz
    ```

2.  **Run the startup script (macOS/Linux):**
    ```bash
    ./start.sh
    ```

The startup script will automatically:
- Create a Python virtual environment
- Install PortAudio (macOS via Homebrew)
- Install all required Python packages from requirements.txt
- Launch the application

For subsequent launches, simply run `./start.sh` again.

#### Manual Installation

If you prefer manual setup or are on Windows:

1.  **Clone and navigate to repository:**
    ```bash
    git clone https://github.com/dr0idattack/PyZazz.git
    cd PyZazz
    ```

2.  **Create virtual environment:**
    ```bash
    python3 -m venv venv
    ```

3.  **Activate virtual environment:**
    ```bash
    # macOS/Linux:
    source venv/bin/activate
    
    # Windows:
    venv\Scripts\activate
    ```

4.  **Install dependencies:**
    ```bash
    pip install -r requirements.txt
    ```

5.  **Run the application:**
    ```bash
    python gui_main_modular.py
    ```

## Quick Start

1.  **Start the Application**:
    ```bash
    ./start.sh
    ```
2.  **Configure DMX Lights** (`DMX Config` tab):
    -   Add your lights with their DMX channel assignments.
    -   The application will auto-detect FTDI-based USB DMX interfaces and switch to hardware mode. If none is found, it will remain in simulator mode.
    -   Test individual lights with the provided controls.
3.  **Create Songs** (`Song Config` tab):
    -   Add songs with settings for intensity, reactivity, and color themes (primary and optional secondary).
    -   Choose from 8 visualization modes (including waveform morphing) or assign video files using the "Browse" button.
    -   Use ▲/▼ buttons to create custom song sequence order for performances.
4.  **Run the Light Show** (`Light Show` tab):
    -   Select a song from the list.
    -   Click "Start Show". The video will automatically play instantly on the external display.
    -   The lights will react in real-time to the audio input.

## Enhanced Lighting System

-   **Frequency-Reactive Lighting**:
    -   **PAR Lights**: Respond to treble frequencies (guitar solos, vocals) with intelligent fade patterns and ultra-fast 0.15s transitions in VeryReactive mode.
    -   **Wash Lights**: React to bass frequencies (drums, bass guitar) with dedicated smooth pulse system and automatic color alternation.
-   **Advanced PAR Fade System**:
    -   **Easy Mode**: 12-beat cycle with 1.2s smooth fades and 4.0s color alternation
    -   **Medium Mode**: 8-beat cycle with 0.7s responsive fades and 3.0s color cycling
    -   **Very Reactive**: 4-beat cycle with 0.15s ultra-fast fades and 2.0s dynamic color changes
    -   **Intelligent Alternation**: PAR lights alternate with ultra-smooth transitions
    -   **Smooth Wash System**: Dedicated 0.60 fade speed with 6-beat cycles and gentle 30% minimum dimming
-   **Enhanced Color Management**:
    -   **Primary Colors**: Main color theme for a song.
    -   **Secondary Colors**: Optional, automatically cycling colors that alternate with the primary, with tempo-aware switching.
    -   **Wash Color Alternation**: Wash lights now alternate between primary/secondary colors every 2-4 seconds based on reactivity mode.
    -   **Ultra-Smooth Fading**: Dedicated wash light fade system with 0.60 speed and 6-unit step limits for seamless transitions.
    -   **Improved BPM Detection**: Auto-corrects double-time and half-time errors for accurate beat sync.

## Video & Visualization Integration

-   **Seamless Mode Switching**: Revolutionary canvas reuse system eliminates screen flashing and fullscreen loss during transitions
-   **Instant Video Startup**: Optimized ffplay configuration provides <1 second startup (eliminated 60-second delays)
-   **Multi-Display Support**: Accurate external display detection using screeninfo library with proper fullscreen positioning
-   **Advanced Visualization Engine**: 8+ dynamic modes with enhanced audio-reactivity and smooth switching
-   **Random Mode Intelligence**: Automatic 45-second cycling with seamless transitions between all visualization modes
-   **Cross-Platform Video**: FFplay-based system works reliably across macOS, Linux, and Windows
-   **Synchronized Playback**: Videos/visualizations start automatically when light show begins
-   **Race Condition Free**: Comprehensive null checks prevent crashes during rapid mode switching
-   **Performance Optimized**: 60fps rendering with intelligent resource management

## Visualization Modes

The system includes 8+ dynamic visualization modes with advanced audio-reactivity:

-   **Psychedelic**: Multi-layered effects with rotating spirals, floating orbs, and color waves
-   **Hyperspace**: 3D space tunnel with streaking stars and energy waves  
-   **Bubbles**: **Wild wind-driven underwater scene** with music-reactive physics, slower natural floating, and chaotic movement patterns
-   **Waveform**: **Enhanced audio waveforms** with reduced spinning, persistent floating particles that pulse with bass, and instrument morphing
-   **Particles**: Dynamic particle system with 100+ audio-reactive particles and advanced physics
-   **Spiral**: **Enhanced 8-spiral system** with 4-layer particles, massive visual improvements, and glow effects
-   **Wild**: High-energy effects with explosive bursts, electric storms, blazing comets, and psychedelic vortexes
-   **Random**: **Seamless auto-switching** between all modes every 45 seconds with canvas reuse technology

### Recent Visualization Enhancements
-   **Seamless Switching**: No more screen flashing or fullscreen loss during mode changes
-   **Enhanced Bubbles**: Wild wind physics with bass-driven currents, 5-layer movement systems, and slower realistic floating
-   **Improved Waveform**: Reduced spinning frequency (80% less), persistent upward-floating particles with bass responsiveness
-   **Fixed Psychedelic**: Eliminated malformed color errors with safe color handling system
-   **Spiral Improvements**: Dramatically increased size, 8 spirals instead of 2, 4-layer particle system with glow effects

All modes support song color integration and 60fps smooth rendering optimized for live performance.

## Configuration Files

All configurations are stored as JSON files in the `config/` directory:

-   `config/songs.json`: Manages the song library, including paths to videos and all lighting settings.
-   `config/lights.json`: Defines the DMX address and channel mapping for each lighting fixture.
-   `config/settings.json`: Contains system-wide preferences for audio, DMX, video, and song sequence order.

## File Structure

```
PyZazz/
├── gui_main_modular.py          # Main application entry point
├── start.sh                     # Smart startup script for macOS
├── requirements.txt             # Python dependencies
├── audio_analyzer.py            # Real-time audio processing
├── dmx_controller.py            # DMX hardware and simulator interface
├── video_controller.py          # Optimized FFplay video automation with instant startup
├── visualization_controller.py  # Advanced fullscreen visualizations with seamless switching
├── config_manager.py            # Manages JSON configuration files
├── color_engine.py              # Intelligent color palette system
├── light_show_engine.py         # Advanced lighting effects
├── dmx_simulator.py             # Real-time light visualization
├── gui/                    # GUI components
│   ├── light_show.py
│   ├── song_config.py
│   └── ...
├── config/                 # Configuration files (JSON)
│   ├── songs.json
│   ├── lights.json
│   └── settings.json
└── videos/                 # Directory for video files
```

## Troubleshooting

-   **DMX Hardware Not Detected**: Ensure your FTDI-based DMX interface is connected. The application will automatically try to use it. If not found, it will default to the simulator.
-   **Video Issues**:
    -   **Fixed: Video startup delays** - Videos now start in <1 second instead of 60 seconds
    -   Ensure the video file path in `config/songs.json` is correct
    -   The controller supports most common video formats (`.mp4`, `.mov`, etc.)
    -   The system is designed for an external display. Make sure one is connected for the intended experience
-   **Visualization Issues**:
    -   **Fixed: Fullscreen loss during switching** - Mode changes now preserve fullscreen state
    -   **Fixed: Screen flashing** - Seamless canvas reuse eliminates visual disruption
    -   **Fixed: Random mode crashes** - Comprehensive race condition prevention
-   **Audio Issues**: Check your microphone permissions in `System Settings`
-   **Song List Not Updating**: Fixed - new songs automatically appear in all tabs without manual refresh
-   **Sequence Order Not Saving**: Fixed - custom song order using ▲/▼ buttons now persists between sessions

## Development

To extend the application:
1.  **Audio Analysis**: Modify `audio_analyzer.py`
2.  **DMX Control**: Extend `dmx_controller.py`
3.  **Video Control**: Update `video_controller.py` (now with optimized ffplay integration)
4.  **Visualization Modes**: Add new modes in `visualizations/` directory inheriting from `BaseVisualization`
5.  **Seamless Switching**: Use `_seamless_switch_to_mode()` for canvas reuse without fullscreen loss
6.  **UI Components**: Add or modify widgets in the `gui/` directory

### Technical Architecture Notes
-   **Canvas Reuse**: New visualizations should support canvas inheritance for seamless switching
-   **Multi-Monitor**: Use screeninfo library for accurate display detection and positioning
-   **Error Handling**: All visualization drawing operations should use try/catch blocks
-   **Threading**: Audio processing occurs in separate threads with proper synchronization
-   **Performance**: Target 60fps rendering with intelligent resource management
