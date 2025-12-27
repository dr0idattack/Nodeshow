import { SerialPort } from 'serialport';

export class SerialDMXDriver {
    private port: SerialPort | null = null;
    private universe: Uint8Array = new Uint8Array(513); // 0-512 channels (index 0 is start code)
    private transmitBuffer: Uint8Array = new Uint8Array(513); // Snapshot buffer for transmission
    private isConnected: boolean = false;
    private frameTimer: NodeJS.Timeout | null = null;
    private isTransmitting: boolean = false; // Lock to prevent buffer corruption
    private frameRequestPending = false;
    private readonly verboseLogging: boolean = process.env.NODE_SHOW_DMX_DEBUG === '1';

    constructor(private devicePath: string) {
        // Initialize universe with zeros
        this.universe.fill(0);
        this.transmitBuffer.fill(0);
    }

    async connect(): Promise<void> {
        try {
            if (this.verboseLogging) {
                console.log(`SerialDMX: Connecting to ${this.devicePath}`);
            }

            this.port = new SerialPort({
                path: this.devicePath,
                baudRate: 250000, // DMX512 standard baud rate
                dataBits: 8,
                stopBits: 2,
                parity: 'none',
            });

            return new Promise((resolve, reject) => {
                this.port!.on('open', () => {
                    if (this.verboseLogging) {
                        console.log(`SerialDMX: Connected to ${this.devicePath}`);
                    }
                    this.isConnected = true;
                    this.startTransmission();
                    resolve();
                });

                this.port!.on('error', (error) => {
                    console.error(`SerialDMX: Connection error:`, error);
                    this.isConnected = false;
                    reject(error);
                });
            });
        } catch (error) {
            console.error(`SerialDMX: Failed to connect:`, error);
            throw error;
        }
    }

    private startTransmission(): void {
        if (this.frameTimer) {
            clearInterval(this.frameTimer);
        }

        // Send DMX frame roughly at 30Hz to avoid overwhelming USB stack
        this.frameTimer = setInterval(() => {
            this.scheduleFrameSend();
        }, 33);

        // Kick off an immediate frame once connected
        this.scheduleFrameSend();
    }

    private sendDMXFrame(): void {
        if (!this.port || !this.isConnected) {
            return;
        }

        // CRITICAL FIX: Prevent buffer corruption during transmission
        // If already transmitting, skip this frame to prevent race condition
        if (this.isTransmitting) {
            return;
        }

        this.isTransmitting = true;

        // DMX512 frame structure:
        // 1. Break (low for 176μs minimum) - handled by serial timing
        // 2. Mark After Break (high for 12μs minimum) - handled by serial timing
        // 3. Start code (0x00)
        // 4. Data (up to 512 bytes)

        try {
            // Send break by briefly changing baud rate (common trick)
            this.port.update({ baudRate: 99900 }, () => {
                // Send null byte at lower baud for break
                this.port!.write([0x00], () => {
                    // Restore normal baud rate
                    this.port!.update({ baudRate: 250000 }, () => {
                        // Send start code + universe data FROM SNAPSHOT BUFFER
                        // This prevents setChannels() from corrupting mid-transmission
                        this.port!.write(this.transmitBuffer, () => {
                            // Release lock after transmission completes
                            this.isTransmitting = false;
                            this.trySendFrame();
                        });
                    });
                });
            });
        } catch (error) {
            console.error('SerialDMX: Transmission error:', error);
            this.isTransmitting = false; // Release lock on error
            this.trySendFrame();
        }
    }

    setChannel(channel: number, value: number): void {
        if (channel >= 1 && channel <= 512) {
            this.universe[channel] = Math.max(0, Math.min(255, value));
        }
    }

    setChannels(channels: { [channel: number]: number }): void {
        for (const [channel, value] of Object.entries(channels)) {
            this.setChannel(parseInt(channel), value);
        }
        this.scheduleFrameSend();
    }

    async disconnect(): Promise<void> {
        if (this.frameTimer) {
            clearInterval(this.frameTimer);
            this.frameTimer = null;
        }

        if (this.port && this.isConnected) {
            // Turn off all channels before disconnecting
            this.universe.fill(0);
            this.transmitBuffer.set(this.universe);
            this.sendDMXFrame();

            return new Promise((resolve) => {
                this.port!.close(() => {
                    if (this.verboseLogging) {
                        console.log('SerialDMX: Disconnected');
                    }
                    this.isConnected = false;
                    this.port = null;
                    resolve();
                });
            });
        }
    }

    isDeviceConnected(): boolean {
        return this.isConnected;
    }

    getUniverseData(): Uint8Array {
        return this.universe.slice(); // Return copy
    }

    private scheduleFrameSend(): void {
        this.frameRequestPending = true;
        this.trySendFrame();
    }

    private trySendFrame(): void {
        if (!this.frameRequestPending) {
            return;
        }
        if (!this.port || !this.isConnected || this.isTransmitting) {
            return;
        }
        this.frameRequestPending = false;
        this.transmitBuffer.set(this.universe);
        this.sendDMXFrame();
    }
}
