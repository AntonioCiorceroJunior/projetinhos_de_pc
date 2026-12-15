import AVFoundation
import Cocoa
import CoreAudio
import WebKit

private let kProjectDir = "/Users/a.ciorcero/bingo-pro"
private let kNodeBin = "/Users/a.ciorcero/.local/bin/node"
private let kTsxCli = "/Users/a.ciorcero/bingo-pro/node_modules/tsx/dist/cli.mjs"
private let kVenvPython = "/Users/a.ciorcero/bingo-pro/.venv/bin/python3"
private let kVoiceScript = "/Users/a.ciorcero/bingo-pro/scripts/offline_voice_listener.py"
private let kVoskModelDir = "/Users/a.ciorcero/bingo-pro/models/vosk-model-small-pt-0.3"
private let kServerPort = 4173
private let kBaseURL = "http://127.0.0.1:\(kServerPort)"
private let kLogPath = (NSHomeDirectory() as NSString).appendingPathComponent("Library/Logs/bingo-pro.log")

// MARK: - 100% Offline Native Microphone + Vosk Portuguese Voice Controller

final class NativeOfflineVoiceController {
    var onStatus: ((String, String) -> Void)?
    var onTranscript: ((String, Bool) -> Void)?
    var onAudioLevel: ((Float) -> Void)?

    private let gateLock = NSLock()
    private var _noiseGate: Float = 0.004
    var noiseGate: Float {
        get {
            gateLock.lock()
            defer { gateLock.unlock() }
            return _noiseGate
        }
        set {
            gateLock.lock()
            _noiseGate = min(0.5, max(0.0, newValue))
            gateLock.unlock()
        }
    }

    private var audioEngine: AVAudioEngine?
    private var voskProcess: Process?
    private var stdinHandle: FileHandle?
    private var stdoutPipe: Pipe?
    private var stdoutBuffer = Data()
    private let audioQueue = DispatchQueue(label: "com.bingo.pro.voice.audio")
    private var isRunning = false
    private var lastSpeechActiveTime: TimeInterval = 0
    private var lastLevelEmitTime: TimeInterval = 0
    private var preRollBuffer: Data?
    private var wasPassingAudio = false
    private var configChangeObserver: NSObjectProtocol?
    var wakeWord: String = ""

    func start() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            var alreadyRunning = false
            self.audioQueue.sync { alreadyRunning = self.isRunning }
            if alreadyRunning {
                self.onStatus?("listening", "Ouvindo comandos offline em português...")
                return
            }

            let authStatus = AVCaptureDevice.authorizationStatus(for: .audio)
            switch authStatus {
            case .authorized:
                self.beginCapture()
            case .notDetermined:
                self.onStatus?("listening", "Solicitando permissão do microfone ao macOS...")
                AVCaptureDevice.requestAccess(for: .audio) { [weak self] granted in
                    DispatchQueue.main.async {
                        guard let self = self else { return }
                        if granted {
                            self.beginCapture()
                        } else {
                            self.onStatus?(
                                "error",
                                "Permissão de microfone negada. Libere o Bingo Pro em Ajustes do Sistema → Privacidade e Segurança → Microfone."
                            )
                        }
                    }
                }
            case .denied, .restricted:
                self.onStatus?(
                    "error",
                    "Microfone bloqueado para o Bingo Pro. Ative em Ajustes do Sistema → Privacidade e Segurança → Microfone."
                )
            @unknown default:
                self.onStatus?("error", "Não foi possível verificar a permissão do microfone.")
            }
        }
    }

    func stop() {
        if let obs = configChangeObserver {
            NotificationCenter.default.removeObserver(obs)
            configChangeObserver = nil
        }
        audioQueue.sync {
            self.isRunning = false
            if let engine = self.audioEngine {
                engine.inputNode.removeTap(onBus: 0)
                engine.stop()
                self.audioEngine = nil
            }
            if let handle = self.stdinHandle {
                try? handle.close()
                self.stdinHandle = nil
            }
            if let pipe = self.stdoutPipe {
                pipe.fileHandleForReading.readabilityHandler = nil
                self.stdoutPipe = nil
            }
            if let proc = self.voskProcess {
                if proc.isRunning {
                    proc.terminate()
                }
                self.voskProcess = nil
            }
            self.stdoutBuffer.removeAll(keepingCapacity: false)
            self.lastSpeechActiveTime = 0
            self.lastLevelEmitTime = 0
        }
        DispatchQueue.main.async { [weak self] in
            self?.onAudioLevel?(0.0)
        }
    }

    private func beginCapture() {
        guard FileManager.default.fileExists(atPath: kVenvPython),
              FileManager.default.fileExists(atPath: kVoiceScript),
              FileManager.default.fileExists(atPath: kVoskModelDir) else {
            onStatus?("error", "Modelo offline de voz em português não encontrado.")
            return
        }

        // Launch 100% offline Vosk recognizer subprocess
        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: kVenvPython)
        proc.arguments = [kVoiceScript]
        proc.currentDirectoryURL = URL(fileURLWithPath: kProjectDir)

        var env = ProcessInfo.processInfo.environment
        env["VOSK_MODEL_PATH"] = kVoskModelDir
        env["PYTHONUNBUFFERED"] = "1"
        if !wakeWord.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            env["VOSK_WAKE_WORD"] = wakeWord
        }
        proc.environment = env

        let inPipe = Pipe()
        let outPipe = Pipe()
        proc.standardInput = inPipe
        proc.standardOutput = outPipe
        proc.standardError = FileHandle.nullDevice

        outPipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let chunk = handle.availableData
            guard !chunk.isEmpty, let self = self else { return }
            self.audioQueue.async {
                self.handleVoskStdout(chunk)
            }
        }

        proc.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                var running = false
                self.audioQueue.sync { running = self.isRunning }
                if running {
                    self.stop()
                    self.onStatus?("idle", "Reconhecimento de voz encerrado.")
                }
            }
        }

        do {
            try proc.run()
        } catch {
            onStatus?("error", "Falha ao iniciar o reconhecedor offline: \(error.localizedDescription)")
            return
        }

        // Configure AVAudioEngine -> 16kHz Int16 mono PCM stream
        let engine = AVAudioEngine()
        let inputNode = engine.inputNode
        let inputFormat = inputNode.outputFormat(forBus: 0)

        guard inputFormat.sampleRate > 0, inputFormat.channelCount > 0,
              let targetFormat = AVAudioFormat(
                commonFormat: .pcmFormatInt16,
                sampleRate: 16000,
                channels: 1,
                interleaved: true
              ),
              let converter = AVAudioConverter(from: inputFormat, to: targetFormat) else {
            proc.terminate()
            onStatus?("error", "Nenhum microfone disponível no Mac.")
            return
        }

        audioQueue.sync {
            self.voskProcess = proc
            self.stdinHandle = inPipe.fileHandleForWriting
            self.stdoutPipe = outPipe
            self.audioEngine = engine
            self.isRunning = true
        }

        let ratio = 16000.0 / inputFormat.sampleRate
        inputNode.installTap(onBus: 0, bufferSize: 4096, format: inputFormat) { [weak self] buffer, _ in
            guard let self = self else { return }
            self.audioQueue.async {
                guard self.isRunning, let writer = self.stdinHandle else { return }
                let outFrameCapacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 64
                guard let converted = AVAudioPCMBuffer(pcmFormat: targetFormat, frameCapacity: outFrameCapacity) else {
                    return
                }
                var supplied = false
                var convError: NSError?
                let inputBlock: AVAudioConverterInputBlock = { _, outStatus in
                    if supplied {
                        outStatus.pointee = .noDataNow
                        return nil
                    }
                    supplied = true
                    outStatus.pointee = .haveData
                    return buffer
                }
                converter.convert(to: converted, error: &convError, withInputFrom: inputBlock)
                if convError != nil || converted.frameLength == 0 {
                    return
                }
                if let int16Ptr = converted.int16ChannelData?[0] {
                    let sampleCount = Int(converted.frameLength)
                    let byteCount = sampleCount * MemoryLayout<Int16>.size

                    // Compute normalized RMS amplitude (0.0 .. 1.0)
                    var sumSquares: Double = 0
                    for i in 0..<sampleCount {
                        let sample = Double(int16Ptr[i]) / 32768.0
                        sumSquares += sample * sample
                    }
                    let rms: Float = sampleCount > 0
                        ? min(1.0, max(0.0, Float(sqrt(sumSquares / Double(sampleCount)))))
                        : 0.0

                    let now = CFAbsoluteTimeGetCurrent()

                    // Throttle VU meter level events to ~10 Hz
                    if now - self.lastLevelEmitTime >= 0.10 {
                        self.lastLevelEmitTime = now
                        DispatchQueue.main.async { [weak self] in
                            self?.onAudioLevel?(rms)
                        }
                    }

                    // Real-time noise gate with 1-chunk pre-roll and ~750ms speech holdover
                    // so first syllables and endings are never chopped, while quiet desk speech
                    // receives gentle automatic gain normalization for Vosk accuracy.
                    let gate = self.noiseGate
                    let passAudio: Bool
                    if gate <= 0.0005 || rms >= gate {
                        self.lastSpeechActiveTime = now
                        passAudio = true
                    } else if (now - self.lastSpeechActiveTime) <= 0.75 {
                        passAudio = true
                    } else {
                        passAudio = false
                    }

                    // Apply gentle auto-gain boost (up to 2.6x) for clear desk-distance recognition
                    var boosted = [Int16](repeating: 0, count: sampleCount)
                    let targetRms: Float = 0.14
                    let gain: Float = rms > 0.002 ? min(2.6, max(1.0, targetRms / rms)) : 1.0
                    for i in 0..<sampleCount {
                        let scaled = Float(int16Ptr[i]) * gain
                        if scaled > 32767.0 {
                            boosted[i] = 32767
                        } else if scaled < -32768.0 {
                            boosted[i] = -32768
                        } else {
                            boosted[i] = Int16(scaled)
                        }
                    }
                    let chunkData = boosted.withUnsafeBufferPointer { Data(buffer: $0) }

                    do {
                        if passAudio {
                            if !self.wasPassingAudio, let preRoll = self.preRollBuffer {
                                try writer.write(contentsOf: preRoll)
                                self.preRollBuffer = nil
                            }
                            try writer.write(contentsOf: chunkData)
                            self.wasPassingAudio = true
                        } else {
                            self.preRollBuffer = chunkData
                            self.wasPassingAudio = false
                            try writer.write(contentsOf: Data(count: byteCount))
                        }
                    } catch {
                        // Pipe closed
                    }
                }
            }
        }

        do {
            engine.prepare()
            try engine.start()
            configChangeObserver = NotificationCenter.default.addObserver(
                forName: .AVAudioEngineConfigurationChange,
                object: engine,
                queue: .main
            ) { [weak self] _ in
                guard let self = self else { return }
                var running = false
                self.audioQueue.sync { running = self.isRunning }
                if running {
                    self.stop()
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
                        self?.start()
                    }
                }
            }
            onStatus?("listening", "Carregando voz offline (pt-BR)...")
        } catch {
            stop()
            onStatus?("error", "Erro ao ativar o microfone: \(error.localizedDescription)")
        }
    }

    private func handleVoskStdout(_ chunk: Data) {
        stdoutBuffer.append(chunk)
        let newline = Data([0x0A])
        while let range = stdoutBuffer.range(of: newline) {
            let lineData = stdoutBuffer.subdata(in: stdoutBuffer.startIndex..<range.lowerBound)
            stdoutBuffer.removeSubrange(stdoutBuffer.startIndex..<range.upperBound)
            guard !lineData.isEmpty,
                  let obj = try? JSONSerialization.jsonObject(with: lineData) as? [String: Any],
                  let type = obj["type"] as? String else {
                continue
            }

            DispatchQueue.main.async { [weak self] in
                guard let self = self else { return }
                var running = false
                self.audioQueue.sync { running = self.isRunning }
                guard running else { return }
                switch type {
                case "ready":
                    self.onStatus?("listening", "Ouvindo comandos offline em português (100% local)")
                case "partial":
                    if let text = obj["text"] as? String, !text.isEmpty {
                        self.onTranscript?(text, false)
                    }
                case "final":
                    if let text = obj["text"] as? String, !text.isEmpty {
                        self.onTranscript?(text, true)
                    }
                case "error":
                    let msg = (obj["message"] as? String) ?? "Erro no reconhecedor offline."
                    self.stop()
                    self.onStatus?("error", msg)
                default:
                    break
                }
            }
        }
    }
}

// MARK: - CoreAudio Output Device Manager (HDMI Route Detection & Switching)

final class CoreAudioOutputManager {
    var onRouteChanged: (([[String: Any]]) -> Void)?

    private var defaultDeviceListener: AudioObjectPropertyListenerBlock?
    private var devicesListListener: AudioObjectPropertyListenerBlock?
    private var screenObserver: NSObjectProtocol?
    private var debounceWork: DispatchWorkItem?

    func startObserving() {
        let systemObject = AudioObjectID(kAudioObjectSystemObject)
        let queue = DispatchQueue.main

        var defaultAddr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        let defaultBlock: AudioObjectPropertyListenerBlock = { [weak self] _, _ in
            self?.scheduleNotify()
        }
        defaultDeviceListener = defaultBlock
        AudioObjectAddPropertyListenerBlock(systemObject, &defaultAddr, queue, defaultBlock)

        var listAddr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDevices,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        let listBlock: AudioObjectPropertyListenerBlock = { [weak self] _, _ in
            self?.scheduleNotify()
        }
        devicesListListener = listBlock
        AudioObjectAddPropertyListenerBlock(systemObject, &listAddr, queue, listBlock)

        screenObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.scheduleNotify()
        }
    }

    func stopObserving() {
        debounceWork?.cancel()
        debounceWork = nil
        let systemObject = AudioObjectID(kAudioObjectSystemObject)

        if let block = defaultDeviceListener {
            var addr = AudioObjectPropertyAddress(
                mSelector: kAudioHardwarePropertyDefaultOutputDevice,
                mScope: kAudioObjectPropertyScopeGlobal,
                mElement: kAudioObjectPropertyElementMain
            )
            AudioObjectRemovePropertyListenerBlock(systemObject, &addr, DispatchQueue.main, block)
            defaultDeviceListener = nil
        }

        if let block = devicesListListener {
            var addr = AudioObjectPropertyAddress(
                mSelector: kAudioHardwarePropertyDevices,
                mScope: kAudioObjectPropertyScopeGlobal,
                mElement: kAudioObjectPropertyElementMain
            )
            AudioObjectRemovePropertyListenerBlock(systemObject, &addr, DispatchQueue.main, block)
            devicesListListener = nil
        }

        if let obs = screenObserver {
            NotificationCenter.default.removeObserver(obs)
            screenObserver = nil
        }
    }

    private func scheduleNotify() {
        debounceWork?.cancel()
        let work = DispatchWorkItem { [weak self] in
            guard let self = self else { return }
            self.onRouteChanged?(self.listOutputDevices())
        }
        debounceWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25, execute: work)
    }

    func defaultOutputDeviceID() -> AudioDeviceID {
        var deviceID = AudioDeviceID(0)
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &deviceID)
        return deviceID
    }

    func setDefaultOutputDevice(_ deviceID: AudioDeviceID) -> Bool {
        var target = deviceID
        let size = UInt32(MemoryLayout<AudioDeviceID>.size)
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDefaultOutputDevice,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        let status = AudioObjectSetPropertyData(
            AudioObjectID(kAudioObjectSystemObject),
            &addr,
            0,
            nil,
            size,
            &target
        )
        if status == noErr {
            var sysAddr = AudioObjectPropertyAddress(
                mSelector: kAudioHardwarePropertyDefaultSystemOutputDevice,
                mScope: kAudioObjectPropertyScopeGlobal,
                mElement: kAudioObjectPropertyElementMain
            )
            _ = AudioObjectSetPropertyData(
                AudioObjectID(kAudioObjectSystemObject),
                &sysAddr,
                0,
                nil,
                size,
                &target
            )
            return true
        }
        return false
    }

    func listOutputDevices() -> [[String: Any]] {
        let defaultID = defaultOutputDeviceID()
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioHardwarePropertyDevices,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var dataSize: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &dataSize) == noErr,
              dataSize > 0 else {
            return []
        }

        let count = Int(dataSize) / MemoryLayout<AudioDeviceID>.size
        var deviceIDs = [AudioDeviceID](repeating: 0, count: count)
        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &dataSize, &deviceIDs) == noErr else {
            return []
        }

        var results: [[String: Any]] = []
        for id in deviceIDs {
            guard outputChannelCount(for: id) > 0 else { continue }
            let name = stringProperty(for: id, selector: kAudioObjectPropertyName) ?? "Dispositivo \(id)"
            let uid = stringProperty(for: id, selector: kAudioDevicePropertyDeviceUID) ?? "\(id)"
            let transport = transportLabel(for: id)
            let sampleRate = nominalSampleRate(for: id)
            results.append([
                "id": Int(id),
                "uid": uid,
                "name": name,
                "transport": transport,
                "isDefault": id == defaultID,
                "sampleRate": Int(sampleRate.rounded()),
            ])
        }
        return results
    }

    private func outputChannelCount(for deviceID: AudioDeviceID) -> Int {
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyStreamConfiguration,
            mScope: kAudioDevicePropertyScopeOutput,
            mElement: kAudioObjectPropertyElementMain
        )
        var size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(deviceID, &addr, 0, nil, &size) == noErr,
              size >= UInt32(MemoryLayout<AudioBufferList>.size) else {
            return 0
        }
        let rawPtr = UnsafeMutableRawPointer.allocate(
            byteCount: Int(size),
            alignment: MemoryLayout<AudioBufferList>.alignment
        )
        defer { rawPtr.deallocate() }
        guard AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, rawPtr) == noErr else {
            return 0
        }
        let bufferList = UnsafeMutableAudioBufferListPointer(rawPtr.assumingMemoryBound(to: AudioBufferList.self))
        return bufferList.reduce(0) { $0 + Int($1.mNumberChannels) }
    }

    private func stringProperty(for deviceID: AudioDeviceID, selector: AudioObjectPropertySelector) -> String? {
        var addr = AudioObjectPropertyAddress(
            mSelector: selector,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var cfStr: Unmanaged<CFString>?
        var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        guard AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, &cfStr) == noErr,
              let resolved = cfStr?.takeRetainedValue() else {
            return nil
        }
        return resolved as String
    }

    private func transportLabel(for deviceID: AudioDeviceID) -> String {
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyTransportType,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var transport: UInt32 = 0
        var size = UInt32(MemoryLayout<UInt32>.size)
        guard AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, &transport) == noErr else {
            return "unknown"
        }
        switch transport {
        case kAudioDeviceTransportTypeHDMI:
            return "hdmi"
        case kAudioDeviceTransportTypeDisplayPort:
            return "displayport"
        case kAudioDeviceTransportTypeBuiltIn:
            return "builtin"
        case kAudioDeviceTransportTypeUSB:
            return "usb"
        case kAudioDeviceTransportTypeBluetooth, kAudioDeviceTransportTypeBluetoothLE:
            return "bluetooth"
        case kAudioDeviceTransportTypeAirPlay:
            return "airplay"
        case kAudioDeviceTransportTypeVirtual:
            return "virtual"
        default:
            return "other"
        }
    }

    private func nominalSampleRate(for deviceID: AudioDeviceID) -> Double {
        var addr = AudioObjectPropertyAddress(
            mSelector: kAudioDevicePropertyNominalSampleRate,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain
        )
        var rate: Float64 = 0
        var size = UInt32(MemoryLayout<Float64>.size)
        guard AudioObjectGetPropertyData(deviceID, &addr, 0, nil, &size, &rate) == noErr else {
            return 0
        }
        return rate
    }
}

// MARK: - Window Controller

final class BingoWindowController: NSObject, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    let window: NSWindow
    let webView: WKWebView
    let isTV: Bool
    var onWindowClosed: ((BingoWindowController) -> Void)?
    var onOpenTVWindow: ((URL) -> Void)?
    var onRequestQuit: (() -> Void)?
    var onStartVoice: (() -> Void)?
    var onStopVoice: (() -> Void)?
    var onSetNoiseGate: ((Float) -> Void)?
    var onSetWakeWord: ((String) -> Void)?
    var onGetAudioDevices: (() -> Void)?
    var onSetAudioOutput: ((UInt32) -> Void)?
    private var pendingDownloadURL: URL?

    init(url: URL, title: String, isTV: Bool, configuration sharedConfig: WKWebViewConfiguration? = nil) {
        self.isTV = isTV

        let config = sharedConfig ?? WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        let contentController = config.userContentController

        let targetScreen: NSScreen? = isTV
            ? (NSScreen.screens.first(where: { $0 != NSScreen.main }) ?? NSScreen.main)
            : NSScreen.main
        let screenFrame = targetScreen?.visibleFrame ?? NSRect(x: 80, y: 80, width: 1400, height: 880)
        let width = min(isTV ? 1440 : 1480, max(1080, screenFrame.width * 0.92))
        let height = min(isTV ? 900 : 920, max(700, screenFrame.height * 0.92))
        let originX = screenFrame.origin.x + (screenFrame.width - width) / 2.0 + (isTV && NSScreen.screens.count == 1 ? 36 : 0)
        let originY = screenFrame.origin.y + (screenFrame.height - height) / 2.0 - (isTV && NSScreen.screens.count == 1 ? 24 : 0)

        let styleMask: NSWindow.StyleMask = [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView]
        let win = NSWindow(
            contentRect: NSRect(x: originX, y: originY, width: width, height: height),
            styleMask: styleMask,
            backing: .buffered,
            defer: false
        )
        win.title = title
        win.titleVisibility = .hidden
        win.titlebarAppearsTransparent = true
        win.isMovableByWindowBackground = false
        win.backgroundColor = NSColor(red: 0.020, green: 0.118, blue: 0.071, alpha: 1.0)
        win.minSize = NSSize(width: 960, height: 640)
        win.collectionBehavior = [.fullScreenPrimary, .managed]
        win.isReleasedWhenClosed = false

        // Hide standard traffic lights because our always-visible WindowBar provides -, □, X across all screens & fullscreen
        win.standardWindowButton(.closeButton)?.isHidden = true
        win.standardWindowButton(.miniaturizeButton)?.isHidden = true
        win.standardWindowButton(.zoomButton)?.isHidden = true

        let wv = WKWebView(frame: win.contentView?.bounds ?? .zero, configuration: config)
        wv.autoresizingMask = [.width, .height]
        wv.setValue(false, forKey: "drawsBackground")
        win.contentView?.addSubview(wv)

        self.window = win
        self.webView = wv

        super.init()

        contentController.removeScriptMessageHandler(forName: "bingoNative")
        contentController.add(self, name: "bingoNative")
        win.delegate = self
        wv.uiDelegate = self
        wv.navigationDelegate = self

        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        wv.load(request)
    }

    func show() {
        if window.isMiniaturized {
            window.deminiaturize(nil)
        }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func reload() {
        webView.reload()
    }

    func toggleFullscreen() {
        window.toggleFullScreen(nil)
    }

    func minimize() {
        if window.styleMask.contains(.fullScreen) {
            window.toggleFullScreen(nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.65) { [weak self] in
                self?.window.miniaturize(nil)
            }
        } else {
            window.miniaturize(nil)
        }
    }

    func dispatchNativeSpeechEvent(_ payload: [String: Any]) {
        dispatchCustomEvent("bingo-native-speech", payload: payload)
    }

    func dispatchCustomEvent(_ eventName: String, payload: Any) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else {
            return
        }
        let js = "window.dispatchEvent(new CustomEvent('\(eventName)', { detail: \(json) }));"
        DispatchQueue.main.async { [weak self] in
            self?.webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - NSWindowDelegate

    func windowWillClose(_ notification: Notification) {
        webView.configuration.userContentController.removeScriptMessageHandler(forName: "bingoNative")
        onWindowClosed?(self)
    }

    func windowDidEnterFullScreen(_ notification: Notification) {
        notifyFullscreenState(true)
    }

    func windowDidExitFullScreen(_ notification: Notification) {
        notifyFullscreenState(false)
    }

    private func notifyFullscreenState(_ isFullscreen: Bool) {
        let js = "window.dispatchEvent(new CustomEvent('bingo-native-fullscreen', { detail: { isFullscreen: \(isFullscreen ? "true" : "false") } }));"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "bingoNative",
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else {
            return
        }

        switch action {
        case "minimize":
            minimize()
        case "toggleExpand":
            toggleFullscreen()
        case "zoom":
            window.zoom(nil)
        case "drag":
            if let event = NSApp.currentEvent {
                window.performDrag(with: event)
            }
        case "close":
            if isTV {
                window.close()
            } else {
                onRequestQuit?()
            }
        case "openTV":
            if let tvUrl = URL(string: "\(kBaseURL)/tv") {
                onOpenTVWindow?(tvUrl)
            }
        case "startVoice":
            onStartVoice?()
        case "stopVoice":
            onStopVoice?()
        case "setNoiseGate":
            if let value = body["value"] as? Double {
                onSetNoiseGate?(Float(min(0.5, max(0.0, value))))
            } else if let num = body["value"] as? NSNumber {
                onSetNoiseGate?(Float(min(0.5, max(0.0, num.doubleValue))))
            }
        case "setWakeWord":
            if let word = body["value"] as? String {
                onSetWakeWord?(word)
            }
        case "getAudioDevices":
            onGetAudioDevices?()
        case "setAudioOutput":
            if let idNum = body["deviceId"] as? NSNumber {
                onSetAudioOutput?(idNum.uint32Value)
            }
        case "savePdf":
            if let base64 = body["base64"] as? String,
               let filename = body["filename"] as? String {
                savePdfBase64(base64, filename: filename)
            }
        default:
            break
        }
    }

    private func savePdfBase64(_ base64: String, filename: String) {
        let cleanName = (filename as NSString).lastPathComponent
        let safeName = cleanName.isEmpty ? "bingo-cartelas.pdf" : cleanName
        let cleanedB64: String
        if let commaIdx = base64.firstIndex(of: ",") {
            cleanedB64 = String(base64[base64.index(after: commaIdx)...])
        } else {
            cleanedB64 = base64
        }
        guard let data = Data(base64Encoded: cleanedB64, options: .ignoreUnknownCharacters) else {
            return
        }
        let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Downloads")
        let targetURL = uniqueFileURL(in: downloads, preferredName: safeName)
        do {
            try data.write(to: targetURL, options: .atomic)
            NSWorkspace.shared.open(targetURL)
        } catch {
            NSLog("[BingoPro] Failed to write PDF: \(error.localizedDescription)")
        }
    }

    private func uniqueFileURL(in dir: URL, preferredName: String) -> URL {
        let fm = FileManager.default
        let base = (preferredName as NSString).deletingPathExtension
        let ext = (preferredName as NSString).pathExtension
        var candidate = dir.appendingPathComponent(preferredName)
        var index = 1
        while fm.fileExists(atPath: candidate.path) {
            let name = ext.isEmpty ? "\(base)-\(index)" : "\(base)-\(index).\(ext)"
            candidate = dir.appendingPathComponent(name)
            index += 1
        }
        return candidate
    }

    // MARK: - WKUIDelegate (Native Camera / Mic Permission + Second Window)

    @available(macOS 12.0, *)
    func webView(
        _ webView: WKWebView,
        requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo,
        type: WKMediaCaptureType,
        decisionHandler: @escaping (WKPermissionDecision) -> Void
    ) {
        guard origin.host == "127.0.0.1" || origin.host == "localhost" else {
            decisionHandler(.prompt)
            return
        }

        // Explicitly trigger macOS native app-level permission dialog for Bingo Pro.app
        switch type {
        case .camera:
            AVCaptureDevice.requestAccess(for: .video) { granted in
                DispatchQueue.main.async {
                    decisionHandler(granted ? .grant : .deny)
                }
            }
        case .microphone:
            AVCaptureDevice.requestAccess(for: .audio) { granted in
                DispatchQueue.main.async {
                    decisionHandler(granted ? .grant : .deny)
                }
            }
        case .cameraAndMicrophone:
            AVCaptureDevice.requestAccess(for: .video) { camGranted in
                AVCaptureDevice.requestAccess(for: .audio) { micGranted in
                    DispatchQueue.main.async {
                        decisionHandler((camGranted && micGranted) ? .grant : .deny)
                    }
                }
            }
        @unknown default:
            decisionHandler(.grant)
        }
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let targetURL = navigationAction.request.url {
            if targetURL.path.contains("/tv") || targetURL.query?.contains("tv=1") == true {
                onOpenTVWindow?(targetURL)
            } else {
                NSWorkspace.shared.open(targetURL)
            }
        }
        return nil
    }

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    // MARK: - WKNavigationDelegate & WKDownloadDelegate

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Downloads")
        let dest = uniqueFileURL(in: downloads, preferredName: suggestedFilename)
        pendingDownloadURL = dest
        completionHandler(dest)
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let url = pendingDownloadURL {
            NSWorkspace.shared.open(url)
            pendingDownloadURL = nil
        }
    }
}

// MARK: - Application Delegate (Dock + Menu Bar Tray + Managed Offline Server + Offline Voice)

final class BingoProAppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem?
    private var mainWindowController: BingoWindowController?
    private var tvWindowController: BingoWindowController?
    private var managedServer: Process?
    private var serverLogHandle: FileHandle?
    private var liveActivityToken: NSObjectProtocol?
    private let audioOutputManager = CoreAudioOutputManager()
    private let voiceController = NativeOfflineVoiceController()
    private var isQuitting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        liveActivityToken = ProcessInfo.processInfo.beginActivity(
            options: [.userInitiatedAllowingIdleSystemSleep, .latencyCritical],
            reason: "Bingo Pro Live Event Broadcast & Audio"
        )
        audioOutputManager.onRouteChanged = { [weak self] devices in
            self?.mainWindowController?.dispatchCustomEvent("bingo-audio-devices", payload: devices)
            self?.mainWindowController?.dispatchCustomEvent("bingo-audio-route-changed", payload: ["devices": devices])
        }
        audioOutputManager.startObserving()
        setupMainMenu()
        setupStatusBarTray()

        voiceController.onStatus = { [weak self] status, message in
            self?.mainWindowController?.dispatchNativeSpeechEvent([
                "type": "status",
                "status": status,
                "message": message,
            ])
        }
        voiceController.onTranscript = { [weak self] text, isFinal in
            self?.mainWindowController?.dispatchNativeSpeechEvent([
                "type": "transcript",
                "text": text,
                "isFinal": isFinal,
            ])
        }
        voiceController.onAudioLevel = { [weak self] level in
            let rounded = (Double(level) * 1000.0).rounded() / 1000.0
            self?.mainWindowController?.dispatchNativeSpeechEvent([
                "type": "level",
                "level": rounded,
            ])
        }

        ensureServerRunning { [weak self] ready in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if !ready {
                    let alert = NSAlert()
                    alert.messageText = "Não foi possível iniciar o servidor local do Bingo Pro"
                    alert.informativeText = "Verifique o log em \(kLogPath)."
                    alert.alertStyle = .critical
                    alert.runModal()
                    NSApp.terminate(nil)
                    return
                }
                self.openMainWindow()
            }
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if let main = mainWindowController {
            main.show()
        } else {
            openMainWindow()
        }
        return true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return false
    }

    func applicationWillTerminate(_ notification: Notification) {
        isQuitting = true
        audioOutputManager.stopObserving()
        voiceController.stop()
        stopManagedServer()
        if let token = liveActivityToken {
            ProcessInfo.processInfo.endActivity(token)
            liveActivityToken = nil
        }
        try? serverLogHandle?.close()
        serverLogHandle = nil
    }

    // MARK: - Native Menu Bar

    private func setupMainMenu() {
        let mainMenu = NSMenu()

        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Mostrar Bingo Pro", action: #selector(menuShowMain), keyEquivalent: "")
        appMenu.addItem(withTitle: "Abrir Modo TV (Segunda Tela)", action: #selector(menuOpenTV), keyEquivalent: "t")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Ocultar Bingo Pro", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "Encerrar Bingo Pro", action: #selector(menuQuit), keyEquivalent: "q")
        appMenuItem.submenu = appMenu

        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: "Editar")
        editMenu.addItem(withTitle: "Desfazer", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Refazer", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Recortar", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copiar", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Colar", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Selecionar Tudo", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu

        let viewMenuItem = NSMenuItem()
        mainMenu.addItem(viewMenuItem)
        let viewMenu = NSMenu(title: "Visualizar")
        viewMenu.addItem(withTitle: "Recarregar", action: #selector(menuReload), keyEquivalent: "r")
        viewMenu.addItem(withTitle: "Tela Cheia", action: #selector(menuToggleFullscreen), keyEquivalent: "f")
        viewMenuItem.submenu = viewMenu

        let winMenuItem = NSMenuItem()
        mainMenu.addItem(winMenuItem)
        let winMenu = NSMenu(title: "Janela")
        winMenu.addItem(withTitle: "Minimizar", action: #selector(menuMinimize), keyEquivalent: "m")
        winMenu.addItem(withTitle: "Fechar Janela", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        winMenuItem.submenu = winMenu

        NSApp.mainMenu = mainMenu
    }

    // MARK: - Menu Bar Tray (Bandeja de Apps do macOS)

    private func setupStatusBarTray() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = item.button {
            if let symbol = NSImage(systemSymbolName: "circle.grid.3x3.circle.fill", accessibilityDescription: "Bingo Pro") {
                symbol.isTemplate = true
                button.image = symbol
                button.imagePosition = .imageLeading
                button.title = " Bingo"
            } else {
                button.title = "🎱 Bingo"
            }
            button.toolTip = "Bingo Pro 3D (100% Offline) — Clique para abrir ou encerrar"
        }

        let menu = NSMenu()
        let titleItem = NSMenuItem(title: "Bingo Pro 3D • 100% Offline", action: nil, keyEquivalent: "")
        titleItem.isEnabled = false
        menu.addItem(titleItem)
        menu.addItem(NSMenuItem.separator())

        let showItem = NSMenuItem(title: "Abrir / Mostrar Bingo Pro", action: #selector(menuShowMain), keyEquivalent: "")
        showItem.target = self
        menu.addItem(showItem)

        let tvItem = NSMenuItem(title: "Abrir Modo TV (Segunda Tela)", action: #selector(menuOpenTV), keyEquivalent: "")
        tvItem.target = self
        menu.addItem(tvItem)

        let fsItem = NSMenuItem(title: "Expandir / Tela Cheia", action: #selector(menuToggleFullscreen), keyEquivalent: "")
        fsItem.target = self
        menu.addItem(fsItem)

        let minItem = NSMenuItem(title: "Minimizar Janela", action: #selector(menuMinimize), keyEquivalent: "")
        minItem.target = self
        menu.addItem(minItem)

        let reloadItem = NSMenuItem(title: "Recarregar Interface", action: #selector(menuReload), keyEquivalent: "")
        reloadItem.target = self
        menu.addItem(reloadItem)

        menu.addItem(NSMenuItem.separator())

        let quitItem = NSMenuItem(title: "Encerrar Bingo Pro", action: #selector(menuQuit), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        item.menu = menu
        self.statusItem = item
    }

    // MARK: - Window Management

    private func openMainWindow() {
        if let existing = mainWindowController {
            existing.show()
            return
        }
        guard let url = URL(string: kBaseURL) else { return }
        let ctrl = BingoWindowController(url: url, title: "BINGO PRO 3D", isTV: false)
        ctrl.onOpenTVWindow = { [weak self] tvUrl in
            self?.openTVWindow(url: tvUrl)
        }
        ctrl.onRequestQuit = { [weak self] in
            self?.menuQuit()
        }
        ctrl.onStartVoice = { [weak self] in
            self?.voiceController.start()
        }
        ctrl.onStopVoice = { [weak self] in
            self?.voiceController.stop()
        }
        ctrl.onSetNoiseGate = { [weak self] gate in
            self?.voiceController.noiseGate = gate
        }
        ctrl.onSetWakeWord = { [weak self] word in
            self?.voiceController.wakeWord = word
        }
        ctrl.onGetAudioDevices = { [weak self] in
            guard let self = self else { return }
            let devices = self.audioOutputManager.listOutputDevices()
            self.mainWindowController?.dispatchCustomEvent("bingo-audio-devices", payload: devices)
        }
        ctrl.onSetAudioOutput = { [weak self] deviceID in
            guard let self = self else { return }
            _ = self.audioOutputManager.setDefaultOutputDevice(AudioDeviceID(deviceID))
            let devices = self.audioOutputManager.listOutputDevices()
            self.mainWindowController?.dispatchCustomEvent("bingo-audio-devices", payload: devices)
            self.mainWindowController?.dispatchCustomEvent("bingo-audio-route-changed", payload: ["devices": devices])
        }
        ctrl.onWindowClosed = { [weak self] closed in
            guard let self = self else { return }
            if self.mainWindowController === closed {
                self.voiceController.stop()
                self.mainWindowController = nil
            }
        }
        mainWindowController = ctrl
        ctrl.show()
    }

    private func openTVWindow(url: URL) {
        if let existing = tvWindowController {
            existing.show()
            return
        }
        let ctrl = BingoWindowController(url: url, title: "BINGO PRO 3D — Modo TV", isTV: true)
        ctrl.onWindowClosed = { [weak self] closed in
            if self?.tvWindowController === closed {
                self?.tvWindowController = nil
            }
        }
        tvWindowController = ctrl
        ctrl.show()
    }

    // MARK: - Actions

    @objc private func menuShowMain() {
        openMainWindow()
    }

    @objc private func menuOpenTV() {
        if let url = URL(string: "\(kBaseURL)/tv") {
            openTVWindow(url: url)
        }
    }

    @objc private func menuReload() {
        if let keyWin = NSApp.keyWindow {
            if mainWindowController?.window === keyWin {
                mainWindowController?.reload()
                return
            }
            if tvWindowController?.window === keyWin {
                tvWindowController?.reload()
                return
            }
        }
        mainWindowController?.reload()
    }

    @objc private func menuToggleFullscreen() {
        if let keyWin = NSApp.keyWindow {
            keyWin.toggleFullScreen(nil)
        } else {
            mainWindowController?.toggleFullscreen()
        }
    }

    @objc private func menuMinimize() {
        if let keyWin = NSApp.keyWindow {
            if tvWindowController?.window === keyWin {
                tvWindowController?.minimize()
                return
            }
        }
        mainWindowController?.minimize()
    }

    @objc private func menuQuit() {
        isQuitting = true
        voiceController.stop()
        stopManagedServer()
        NSApp.terminate(nil)
    }

    // MARK: - Local 100% Offline Node.js Server Lifecycle (Zero npx / Zero Network)

    private func isServerHealthy() -> Bool {
        guard let url = URL(string: "\(kBaseURL)/api/health") else { return false }
        var request = URLRequest(url: url, timeoutInterval: 0.7)
        request.httpMethod = "GET"
        let sem = DispatchSemaphore(value: 0)
        var ok = false
        URLSession.shared.dataTask(with: request) { _, response, _ in
            if let http = response as? HTTPURLResponse, http.statusCode == 200 {
                ok = true
            }
            sem.signal()
        }.resume()
        _ = sem.wait(timeout: .now() + 0.9)
        return ok
    }

    private func ensureServerRunning(completion: @escaping (Bool) -> Void) {
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            if self.isServerHealthy() {
                completion(true)
                return
            }

            let logsDir = (kLogPath as NSString).deletingLastPathComponent
            try? FileManager.default.createDirectory(atPath: logsDir, withIntermediateDirectories: true)
            if !FileManager.default.fileExists(atPath: kLogPath) {
                FileManager.default.createFile(atPath: kLogPath, contents: nil)
            }

            let proc = Process()
            proc.currentDirectoryURL = URL(fileURLWithPath: kProjectDir)
            // Invoke local Node + local tsx directly — 100% offline, never touches npm/network
            proc.executableURL = URL(fileURLWithPath: kNodeBin)
            proc.arguments = [kTsxCli, "server/index.ts"]

            var env = ProcessInfo.processInfo.environment
            let extraPath = "\(NSHomeDirectory())/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
            env["PATH"] = extraPath + (env["PATH"].map { ":\($0)" } ?? "")
            env["PORT"] = "\(kServerPort)"
            proc.environment = env

            if let logHandle = FileHandle(forWritingAtPath: kLogPath) {
                logHandle.seekToEndOfFile()
                proc.standardOutput = logHandle
                proc.standardError = logHandle
                self.serverLogHandle = logHandle
            }

            do {
                try proc.run()
                self.managedServer = proc
            } catch {
                NSLog("[BingoPro] Failed to spawn server: \(error.localizedDescription)")
                completion(false)
                return
            }

            for _ in 0..<40 {
                if self.isServerHealthy() {
                    completion(true)
                    return
                }
                Thread.sleep(forTimeInterval: 0.25)
            }
            completion(false)
        }
    }

    private func stopManagedServer() {
        if let url = URL(string: "\(kBaseURL)/api/say/stop") {
            var req = URLRequest(url: url, timeoutInterval: 0.3)
            req.httpMethod = "POST"
            URLSession.shared.dataTask(with: req).resume()
        }

        guard let proc = managedServer else { return }
        managedServer = nil

        if proc.isRunning {
            let pid = proc.processIdentifier
            proc.terminate()

            // Wait briefly for Node's SIGTERM shutdown handler to stop managed `ollama serve` cleanly
            let sem = DispatchSemaphore(value: 0)
            DispatchQueue.global(qos: .userInitiated).async {
                proc.waitUntilExit()
                sem.signal()
            }
            if sem.wait(timeout: .now() + 2.5) == .timedOut && proc.isRunning {
                kill(pid, SIGKILL)
            }
        }
    }
}

// MARK: - Main Entrypoint

let app = NSApplication.shared
let delegate = BingoProAppDelegate()
app.delegate = delegate
app.run()
