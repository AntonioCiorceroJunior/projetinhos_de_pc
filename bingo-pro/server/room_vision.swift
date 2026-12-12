import Foundation
import Vision
import CoreImage
import ImageIO
import CoreGraphics

struct RoomVisionOutput: Encodable {
    let ok: Bool
    let facesCount: Int
    let raisedHandsCount: Int
    let visionMs: Int
    let error: String?
}

func emitAndExit(_ output: RoomVisionOutput, exitCode: Int32 = 0) -> Never {
    let encoder = JSONEncoder()
    encoder.outputFormatting = []
    if let data = try? encoder.encode(output),
       let json = String(data: data, encoding: .utf8) {
        print(json)
    } else {
        print("{\"ok\":false,\"facesCount\":0,\"raisedHandsCount\":0,\"visionMs\":0,\"error\":\"Failed to encode JSON\"}")
    }
    exit(exitCode)
}

func loadFastCGImage(from url: URL) -> CGImage? {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
        return nil
    }

    // Use ImageIO thumbnail creation with transform to decode + orient + cap max dimension to 960px in a single pass
    let options: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: 960,
        kCGImageSourceShouldCacheImmediately: false
    ]

    if let thumb = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) {
        return thumb
    }

    // Fallback via CoreImage if ImageIO thumbnail fails
    guard var ciImage = CIImage(contentsOf: url) else {
        return nil
    }
    if let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
       let rawOrientation = properties[kCGImagePropertyOrientation] as? UInt32,
       let orientation = CGImagePropertyOrientation(rawValue: rawOrientation),
       orientation != .up {
        ciImage = ciImage.oriented(orientation)
    }
    let context = CIContext(options: [.useSoftwareRenderer: false])
    return context.createCGImage(ciImage, from: ciImage.extent)
}

func isHandRaised(in observation: VNHumanBodyPoseObservation) -> Bool {
    guard let points = try? observation.recognizedPoints(.all) else {
        return false
    }

    let wristMinConfidence: VNConfidence = 0.35
    let refMinConfidence: VNConfidence = 0.25
    let raiseMargin: CGFloat = 0.04

    let neck = points[.neck]
    let leftShoulder = points[.leftShoulder]
    let rightShoulder = points[.rightShoulder]

    func wristRaised(_ wrist: VNRecognizedPoint?, shoulder: VNRecognizedPoint?) -> Bool {
        guard let w = wrist, w.confidence > wristMinConfidence else {
            return false
        }
        // Vision coordinates are normalized bottom-up (y=0 bottom, y=1 top)
        if let s = shoulder, s.confidence > refMinConfidence {
            if w.location.y > s.location.y + raiseMargin {
                return true
            }
        }
        if let n = neck, n.confidence > refMinConfidence {
            if w.location.y > n.location.y + raiseMargin {
                return true
            }
        }
        return false
    }

    return wristRaised(points[.leftWrist], shoulder: leftShoulder)
        || wristRaised(points[.rightWrist], shoulder: rightShoulder)
}

// --- Main Entrypoint ---

let startNs = DispatchTime.now().uptimeNanoseconds

guard CommandLine.arguments.count >= 2 else {
    emitAndExit(
        RoomVisionOutput(ok: false, facesCount: 0, raisedHandsCount: 0, visionMs: 0, error: "Usage: room-vision <image-path>"),
        exitCode: 1
    )
}

let imagePath = CommandLine.arguments[1]
guard FileManager.default.fileExists(atPath: imagePath) else {
    emitAndExit(
        RoomVisionOutput(ok: false, facesCount: 0, raisedHandsCount: 0, visionMs: 0, error: "Image file not found: \(imagePath)"),
        exitCode: 1
    )
}

let imageURL = URL(fileURLWithPath: imagePath)
guard let cgImage = loadFastCGImage(from: imageURL) else {
    emitAndExit(
        RoomVisionOutput(ok: false, facesCount: 0, raisedHandsCount: 0, visionMs: 0, error: "Failed to load image"),
        exitCode: 1
    )
}

let faceRequest = VNDetectFaceRectanglesRequest()
let poseRequest = VNDetectHumanBodyPoseRequest()

let handler = VNImageRequestHandler(cgImage: cgImage, orientation: .up, options: [:])

do {
    try handler.perform([faceRequest, poseRequest])
} catch {
    let elapsedMs = Int((DispatchTime.now().uptimeNanoseconds - startNs) / 1_000_000)
    emitAndExit(
        RoomVisionOutput(
            ok: false,
            facesCount: 0,
            raisedHandsCount: 0,
            visionMs: max(0, elapsedMs),
            error: "Vision analysis failed: \(error.localizedDescription)"
        ),
        exitCode: 1
    )
}

let facesCount = faceRequest.results?.count ?? 0
let poseObservations = poseRequest.results ?? []
var raisedHandsCount = 0
for pose in poseObservations {
    if isHandRaised(in: pose) {
        raisedHandsCount += 1
    }
}

let elapsedMs = Int((DispatchTime.now().uptimeNanoseconds - startNs) / 1_000_000)

emitAndExit(
    RoomVisionOutput(
        ok: true,
        facesCount: facesCount,
        raisedHandsCount: raisedHandsCount,
        visionMs: max(0, elapsedMs),
        error: nil
    ),
    exitCode: 0
)
