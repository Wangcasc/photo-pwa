import AVFoundation
import Photos
import PhotosUI
import UIKit

@MainActor
final class ArchiveMediaPlayback: NSObject, PHLivePhotoViewDelegate {
    private let adapter: PhotoAdapter
    private let finished: (String, Bool) -> Void
    private var token: String?
    private var request: PHImageRequestID?
    private var surface: UIView?
    private var content: UIView?
    private var player: AVPlayer?
    private var paused = false
    private var liveView: PHLivePhotoView?
    private var observers: [NSObjectProtocol] = []

    init(adapter: PhotoAdapter, finished: @escaping (String, Bool) -> Void) {
        self.adapter = adapter
        self.finished = finished
    }

    func play(asset: PHAsset, token: String, in host: UIView, frame: CGRect) {
        stop()
        self.token = token
        let surface = UIView(frame: frame)
        surface.isUserInteractionEnabled = false
        surface.clipsToBounds = true
        surface.layer.cornerRadius = 14
        // Leave the thumbnail visible until PhotoKit resolves the playable resource.
        surface.isHidden = true
        host.addSubview(surface)
        self.surface = surface
        let content = UIView(frame: surface.bounds)
        content.isUserInteractionEnabled = false
        surface.addSubview(content)
        self.content = content

        if asset.mediaType == .video {
            let options = PHVideoRequestOptions()
            options.isNetworkAccessAllowed = false
            request = adapter.images.requestPlayerItem(forVideo: asset, options: options) { [weak self] item, _ in
                DispatchQueue.main.async {
                    guard let self, self.token == token else { return }
                    self.request = nil
                    guard let item else { self.end(failed: true); return }
                    self.showVideo(item, in: content, token: token)
                }
            }
        } else if asset.mediaSubtypes.contains(.photoLive) {
            let options = PHLivePhotoRequestOptions()
            options.isNetworkAccessAllowed = false
            options.deliveryMode = .highQualityFormat
            let edge = max(frame.width, frame.height) * (host.window?.screen.scale ?? 2)
            request = adapter.images.requestLivePhoto(for: asset, targetSize: CGSize(width: edge, height: edge),
                                                      contentMode: .aspectFit, options: options) { [weak self] livePhoto, info in
                guard (info?[PHImageResultIsDegradedKey] as? Bool) != true else { return }
                DispatchQueue.main.async {
                    guard let self, self.token == token else { return }
                    self.request = nil
                    guard let livePhoto else { self.end(failed: true); return }
                    let live = PHLivePhotoView(frame: content.bounds)
                    live.delegate = self
                    live.livePhoto = livePhoto
                    live.contentMode = .scaleAspectFit
                    content.addSubview(live)
                    surface.isHidden = false
                    self.liveView = live
                    live.startPlayback(with: .full)
                }
            }
        } else {
            end(failed: true)
        }
    }

    private func showVideo(_ item: AVPlayerItem, in content: UIView, token: String) {
        let player = AVPlayer(playerItem: item)
        let layer = AVPlayerLayer(player: player)
        layer.frame = content.bounds
        layer.videoGravity = .resizeAspect
        surface?.backgroundColor = .black
        content.layer.addSublayer(layer)
        surface?.isHidden = false
        self.player = player

        let center = NotificationCenter.default
        observers = [
            center.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
                Task { @MainActor in if self?.token == token { self?.end(failed: false) } }
            },
            center.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: item, queue: .main) { [weak self] _ in
                Task { @MainActor in if self?.token == token { self?.end(failed: true) } }
            }
        ]
        if !paused { player.play() }
    }

    func zoom(token expected: String, scale: CGFloat, x: CGFloat, y: CGFloat) {
        guard token == expected else { return }
        content?.transform = CGAffineTransform(a: scale, b: 0, c: 0, d: scale, tx: x, ty: y)
    }

    func setPaused(token expected: String, paused: Bool) {
        guard token == expected else { return }
        self.paused = paused
        if paused { player?.pause() } else { player?.play() }
    }

    func stop(token expected: String? = nil) {
        if let expected, expected != token { return }
        token = nil
        if let request { adapter.images.cancelImageRequest(request) }
        request = nil
        observers.forEach(NotificationCenter.default.removeObserver)
        observers.removeAll()
        player?.pause()
        player = nil
        paused = false
        liveView?.delegate = nil
        liveView?.stopPlayback()
        liveView = nil
        surface?.removeFromSuperview()
        surface = nil
        content = nil
    }

    func end(failed: Bool) {
        guard let token else { return }
        stop()
        finished(token, failed)
    }

    func livePhotoView(_ livePhotoView: PHLivePhotoView, didEndPlaybackWith playbackStyle: PHLivePhotoViewPlaybackStyle) {
        if livePhotoView === liveView { end(failed: false) }
    }
}
