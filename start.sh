#!/bin/bash

# NodeShow - Professional Light Show Controller - Smart Startup Script for macOS

LOG_FILE=""

setup_logging() {
    local log_dir="logs"
    mkdir -p "$log_dir"
    LOG_FILE="$log_dir/nodeshow_$(date +%Y%m%d_%H%M%S).log"
    echo "$LOG_FILE" > "$log_dir/latest.log"
    exec 3>&2
    exec >> "$LOG_FILE" 2>&1
}

# Function to check if setup is needed
needs_setup() {
    # Check if node_modules exists and has required packages
    if [ ! -d "node_modules" ]; then
        return 0  # True - needs setup
    fi
    
    # Check if TypeScript is compiled
    if [ ! -d "dist" ]; then
        return 0  # True - needs setup
    fi
    
    # Check if package.json dependencies are installed
    if ! npm list electron &> /dev/null; then
        return 0  # True - needs setup
    fi
    
    return 1  # False - no setup needed
}

# Quick launch function
quick_launch() {
    setup_logging
    # Create directories if needed
    mkdir -p config styles renderer
    
    # Set library path for libftdi (ARM64 Homebrew) - for DMX hardware support
    export DYLD_LIBRARY_PATH="/opt/homebrew/lib:$DYLD_LIBRARY_PATH"
    
    # Start the application
    npm start
    local exit_code=$?
    if [ $exit_code -ne 0 ]; then
        echo "NodeShow exited with code $exit_code. See $LOG_FILE" >&3
    fi
}

# Full setup function
full_setup() {
    setup_logging
    # Check if Node.js is installed
    if ! command -v node &> /dev/null; then
        echo "ERROR: Node.js not found. Please install Node.js from https://nodejs.org/" >&3
        exit 1
    fi
    
    # Check if npm is installed
    if ! command -v npm &> /dev/null; then
        echo "ERROR: npm not found. Please install Node.js with npm." >&3
        exit 1
    fi

    # Install Node.js dependencies
    npm install

    # Install PortAudio for naudiodon (audio processing)
    if command -v brew &> /dev/null; then
        if ! brew list portaudio &> /dev/null 2>&1; then
            brew install portaudio
        fi
    else
        echo "WARNING: Homebrew not found. You may need to install PortAudio manually for audio processing." >&3
    fi

    # Build TypeScript
    npm run build

    # Create necessary directories
    mkdir -p config styles renderer

    # Check microphone permissions
    echo "Checking system permissions..." >&3
    echo "   If prompted, please grant microphone access for audio analysis." >&3
    echo "   You may also need to grant accessibility permissions for DMX hardware." >&3
}

# Main execution
if needs_setup; then
    full_setup
    # Set library path for libftdi (ARM64 Homebrew) - for DMX hardware
    export DYLD_LIBRARY_PATH="/opt/homebrew/lib:$DYLD_LIBRARY_PATH"
    npm start
    local exit_code=$?
    if [ $exit_code -ne 0 ]; then
        echo "NodeShow exited with code $exit_code. See $LOG_FILE" >&3
    fi
else
    quick_launch
fi
