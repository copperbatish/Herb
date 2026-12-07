// Cloak for iPad and iPhone (part of the Cardboard series).
// While the iPad is screen mirroring or AirPlaying to a TV, the TV shows a video you picked instead of your screen,
// and it keeps playing while you use any other app.
// How: an AVPlayer with external playback. usesExternalPlaybackWhileExternalScreenIsActive makes the video take over the TV
// even during screen mirroring, and the "audio" background mode keeps the AirPlay stream running after you leave the app.
import AVFoundation
import AVKit
import MediaPlayer
import SwiftUI
import UIKit

struct CloakItem: Codable, Identifiable, Equatable {
    var id = UUID()
    var name: String
    var file: String?   // a video saved inside the app
    var link: String?   // a web link
    var url: URL? {
        if let f = file { return CloakStore.videos.appendingPathComponent(f) }
        if let l = link { return URL(string: l) }
        return nil
    }
}

enum CloakStore {
    static var folder: URL {
        let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Cloak", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }
    static var videos: URL {
        let d = folder.appendingPathComponent("Videos", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }
    static var stateFile: URL { folder.appendingPathComponent("state.json") }
}

private struct SavedState: Codable {
    var items: [CloakItem]
    var currentID: UUID?
    var repeatOn: Bool
    var auto: Bool
    var startAt: Double
    var volume: Float
}

@MainActor
final class CloakEngine: ObservableObject {
    @Published var items: [CloakItem] = []
    @Published var currentID: UUID?
    @Published var repeatOn = true { didSet { save() } }
    @Published var auto = true { didSet { save() } }
    @Published var startAt: Double = 0 { didSet { save() } }
    @Published var volume: Float = 1 { didSet { player.volume = volume; save() } }
    @Published var isPlaying = false
    @Published var onTV = false
    @Published var tvName: String?
    @Published var mirroring = false
    @Published var progress: Double = 0
    @Published var duration: Double = 0
    @Published var showVideo = true
    @Published var message = ""

    let player = AVPlayer()
    private var loading = true
    private var tokens: [NSObjectProtocol] = []
    private var kvo: [NSKeyValueObservation] = []
    private var timeToken: Any?

    var current: CloakItem? { items.first { $0.id == currentID } ?? items.first }

    init() {
        load()
        player.allowsExternalPlayback = true
        player.usesExternalPlaybackWhileExternalScreenIsActive = true   // the cloak: during mirroring the TV shows this video, not the screen
        player.actionAtItemEnd = .pause
        player.volume = volume
        setUpAudio()

        kvo.append(player.observe(\.isExternalPlaybackActive, options: [.initial, .new]) { [weak self] _, _ in
            Task { @MainActor in self?.refreshRoute() }
        })
        kvo.append(player.observe(\.timeControlStatus, options: [.new]) { [weak self] p, _ in
            Task { @MainActor in
                self?.isPlaying = p.timeControlStatus != .paused
                self?.refreshRoute()
                self?.updateNowPlaying()
            }
        })
        timeToken = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.5, preferredTimescale: 600), queue: .main) { [weak self] t in
            Task { @MainActor in
                guard let self else { return }
                self.progress = t.seconds.isFinite ? t.seconds : 0
                let d = self.player.currentItem?.duration.seconds ?? 0
                self.duration = d.isFinite ? d : 0
            }
        }
        let nc = NotificationCenter.default
        tokens.append(nc.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.routeChanged() }
        })
        tokens.append(nc.addObserver(forName: UIScreen.didConnectNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.routeChanged() }
        })
        tokens.append(nc.addObserver(forName: UIScreen.didDisconnectNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.refreshRoute() }
        })
        tokens.append(nc.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: nil, queue: .main) { [weak self] n in
            let item = n.object as? AVPlayerItem
            Task { @MainActor in self?.ended(item) }
        })
        tokens.append(nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            let type = (n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init(rawValue:))
            Task { @MainActor in if type == .ended, self?.onTV == true { self?.player.play() } }
        })
        setUpRemote()
        if let c = current { prepare(c) }
        loading = false
        refreshRoute()
    }

    // MARK: TV

    func setUpAudio() {
        let s = AVAudioSession.sharedInstance()
        try? s.setCategory(.playback, mode: .moviePlayback, policy: .longFormVideo)
        try? s.setActive(true)
    }

    var airPlayOutput: AVAudioSessionPortDescription? {
        AVAudioSession.sharedInstance().currentRoute.outputs.first { $0.portType == .airPlay }
    }

    var tvAround: Bool { airPlayOutput != nil || UIScreen.screens.count > 1 }

    func refreshRoute() {
        mirroring = UIScreen.screens.count > 1
        onTV = player.isExternalPlaybackActive
        tvName = airPlayOutput?.portName ?? (mirroring ? "TV" : nil)
    }

    func routeChanged() {
        refreshRoute()
        if auto, !isPlaying, tvAround, current != nil {
            message = "TV connected: cloaking"
            play()
        }
    }

    // MARK: playback

    func prepare(_ item: CloakItem) {
        guard let u = item.url else { return }
        player.replaceCurrentItem(with: AVPlayerItem(url: u))
        currentID = item.id
        if startAt > 0 { player.seek(to: CMTime(seconds: startAt, preferredTimescale: 600)) }
        save()
        updateNowPlaying()
    }

    func play() {
        setUpAudio()
        if player.currentItem == nil, let c = current { prepare(c) }
        player.play()
    }

    func stop() {
        player.pause()
        player.seek(to: CMTime(seconds: startAt, preferredTimescale: 600))
        message = ""
    }

    func select(_ item: CloakItem) {
        prepare(item)
        play()
    }

    func next() {
        guard !items.isEmpty else { return }
        let i = items.firstIndex { $0.id == currentID } ?? -1
        select(items[(i + 1) % items.count])
    }

    private func ended(_ item: AVPlayerItem?) {
        guard let item, item === player.currentItem else { return }
        if items.count > 1, let i = items.firstIndex(where: { $0.id == currentID }) {
            let n = (i + 1) % items.count
            if n == 0 && !repeatOn { stop(); return }
            select(items[n])
        } else if repeatOn {
            player.seek(to: CMTime(seconds: startAt, preferredTimescale: 600))
            player.play()
        }
    }

    // MARK: playlist (videos are copied into the app, so they stay until you remove them)

    func addLink(_ text: String) {
        let s = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let u = URL(string: s), let scheme = u.scheme?.lowercased(), scheme == "http" || scheme == "https" else {
            message = "That isn’t a web link"
            return
        }
        let name = u.lastPathComponent.removingPercentEncoding ?? "Video"
        let it = CloakItem(name: name.isEmpty ? (u.host ?? "Video") : name, file: nil, link: u.absoluteString)
        items.append(it)
        prepare(it)
    }

    func addSaved(_ fileName: String, name: String) {
        let it = CloakItem(name: name, file: fileName, link: nil)
        items.append(it)
        prepare(it)
        message = "Saved in Cloak: \(name)"
    }

    func importFile(_ url: URL) {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let ext = url.pathExtension.isEmpty ? "mov" : url.pathExtension
        let fileName = UUID().uuidString + "." + ext
        do {
            try FileManager.default.copyItem(at: url, to: CloakStore.videos.appendingPathComponent(fileName))
            addSaved(fileName, name: url.lastPathComponent)
        } catch {
            message = "Couldn’t save that video: \(error.localizedDescription)"
        }
    }

    func remove(_ item: CloakItem) {
        if let f = item.file { try? FileManager.default.removeItem(at: CloakStore.videos.appendingPathComponent(f)) }
        let wasCurrent = item.id == currentID
        items.removeAll { $0.id == item.id }
        if wasCurrent {
            player.replaceCurrentItem(with: nil)
            currentID = nil
            if let f = items.first { prepare(f) }
        }
        save()
    }

    // MARK: saving

    private func save() {
        guard !loading else { return }
        let s = SavedState(items: items, currentID: currentID, repeatOn: repeatOn, auto: auto, startAt: startAt, volume: volume)
        if let d = try? JSONEncoder().encode(s) { try? d.write(to: CloakStore.stateFile, options: .atomic) }
    }

    private func load() {
        guard let d = try? Data(contentsOf: CloakStore.stateFile), let s = try? JSONDecoder().decode(SavedState.self, from: d) else { return }
        items = s.items.filter { it in
            guard let f = it.file else { return true }
            return FileManager.default.fileExists(atPath: CloakStore.videos.appendingPathComponent(f).path)
        }
        currentID = s.currentID
        repeatOn = s.repeatOn
        auto = s.auto
        startAt = s.startAt
        volume = s.volume
    }

    // MARK: Lock Screen and Control Center

    private func updateNowPlaying() {
        var info: [String: Any] = [MPMediaItemPropertyTitle: current?.name ?? "Cloak", MPMediaItemPropertyArtist: "Cloak",
                                   MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0]
        if duration > 0 { info[MPMediaItemPropertyPlaybackDuration] = duration; info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = progress }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func setUpRemote() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in Task { @MainActor in self?.play() }; return .success }
        c.pauseCommand.addTarget { [weak self] _ in Task { @MainActor in self?.player.pause() }; return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in
            Task { @MainActor in guard let self else { return }; if self.isPlaying { self.player.pause() } else { self.play() } }
            return .success
        }
        c.nextTrackCommand.addTarget { [weak self] _ in Task { @MainActor in self?.next() }; return .success }
    }
}
