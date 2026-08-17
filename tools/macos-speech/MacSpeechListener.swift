import AVFoundation
import Foundation
import Speech

struct Config {
    var locale: String = "en-US"
}

final class MacSpeechListener {
    private let audioEngine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private let recognizer: SFSpeechRecognizer
    private var lastTranscript = ""
    private var lastSegmentIndex = 0

    init(locale: String) {
        if let specific = SFSpeechRecognizer(locale: Locale(identifier: locale)) {
            recognizer = specific
        } else if let fallback = SFSpeechRecognizer() {
            recognizer = fallback
        } else {
            fatalError("Unable to initialize SFSpeechRecognizer")
        }
    }

    func start() {
        logInfo("Starting macos-speech listener")
        requestAuthorization { [weak self] authorized in
            guard authorized, let self else {
                self?.logError("Speech recognition authorization denied.")
                exit(1)
            }
            self.beginRecognition()
        }
        RunLoop.current.run()
    }

    private func requestAuthorization(completion: @escaping (Bool) -> Void) {
        SFSpeechRecognizer.requestAuthorization { status in
            self.logInfo("Authorization status: \(status.rawValue)")
            DispatchQueue.main.async {
                completion(status == .authorized)
            }
        }
    }

    private func beginRecognition() {
        stopRecognition()

        request = SFSpeechAudioBufferRecognitionRequest()
        request?.shouldReportPartialResults = true
        logInfo("Starting recognition stream")
        lastTranscript = ""
        lastSegmentIndex = 0

        let inputNode = audioEngine.inputNode
        let format = inputNode.outputFormat(forBus: 0)
        inputNode.removeTap(onBus: 0)
        inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
            self?.request?.append(buffer)
        }

        audioEngine.prepare()
        do {
            try audioEngine.start()
            logInfo("Audio engine started")
        } catch {
            logError("Failed to start audio engine: \(error.localizedDescription)")
            return
        }

        recognitionTask = recognizer.recognitionTask(with: request!) { [weak self] result, error in
            guard let self else { return }

            if let result = result {
                let transcript = result.bestTranscription.formattedString
                if transcript != self.lastTranscript {
                    self.lastTranscript = transcript
                    self.emitTranscript(result: result)
                }
                if result.isFinal {
                    self.restartRecognition()
                }
            }

            if let error = error {
                self.logError("Recognition error: \(error.localizedDescription)")
                self.restartRecognition()
            }
        }
    }

    private func restartRecognition() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in
            self?.beginRecognition()
        }
    }

    private func stopRecognition() {
        recognitionTask?.cancel()
        recognitionTask = nil
        request?.endAudio()
        request = nil
        audioEngine.stop()
        audioEngine.inputNode.removeTap(onBus: 0)
    }

    private func emitTranscript(result: SFSpeechRecognitionResult) {
        let segments = result.bestTranscription.segments
        if segments.count < lastSegmentIndex {
            lastSegmentIndex = 0
        }
        let newSegments = segments.dropFirst(lastSegmentIndex)
        let newText = newSegments.map { $0.substring }.joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        if newText.isEmpty {
            return
        }
        lastSegmentIndex = segments.count
        let confidence: Double
        if segments.isEmpty {
            confidence = 1
        } else {
            let total = segments.reduce(0.0) { $0 + Double($1.confidence) }
            confidence = total / Double(segments.count)
        }

        let payload: [String: Any] = [
            "text": newText,
            "confidence": confidence,
            "isFinal": result.isFinal,
        ]

        if let data = try? JSONSerialization.data(withJSONObject: payload),
           let json = String(data: data, encoding: .utf8) {
            print(json)
            fflush(stdout)
        }
    }

    private func logError(_ message: String) {
        FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
    }

    private func logInfo(_ message: String) {
        FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
    }
}

func parseArgs() -> Config {
    var config = Config()
    let args = CommandLine.arguments
    var index = 1
    while index < args.count {
        let arg = args[index]
        if arg == "--locale", index + 1 < args.count {
            config.locale = args[index + 1]
            index += 1
        }
        index += 1
    }
    return config
}

let config = parseArgs()
let listener = MacSpeechListener(locale: config.locale)
listener.start()
