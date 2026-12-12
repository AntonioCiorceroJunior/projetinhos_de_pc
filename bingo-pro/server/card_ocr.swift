import Foundation
import Vision
import CoreImage
import ImageIO
import CoreGraphics

struct OCRToken: Encodable {
    let text: String
    let x: Double
    let y: Double
    let w: Double
    let h: Double
    let confidence: Double
}

struct OCRRegion: Decodable {
    let x: Double
    let y: Double
    let width: Double
    let height: Double
}

struct OCRVariant: Encodable {
    let tokens: [OCRToken]
    let aspectRatio: Double
}

struct OCROutput: Encodable {
    let ok: Bool
    let tokens: [OCRToken]
    let error: String?
    var variants: [OCRVariant]? = nil
}

func emitAndExit(_ output: OCROutput, exitCode: Int32 = 0) -> Never {
    let encoder = JSONEncoder()
    encoder.outputFormatting = []
    if let data = try? encoder.encode(output),
       let json = String(data: data, encoding: .utf8) {
        print(json)
    } else {
        print("{\"ok\":false,\"tokens\":[],\"error\":\"Failed to encode JSON output\"}")
    }
    exit(exitCode)
}

func round5(_ value: Double) -> Double {
    let clamped = min(1.0, max(0.0, value))
    return (clamped * 100000.0).rounded() / 100000.0
}

func loadAndEnhanceImage(from url: URL) -> CGImage? {
    guard var ciImage = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]),
          !ciImage.extent.isEmpty, !ciImage.extent.isInfinite else {
        return nil
    }

    // Normalize extent origin to (0, 0)
    let origin = ciImage.extent.origin
    if origin.x != 0 || origin.y != 0 {
        ciImage = ciImage.transformed(by: CGAffineTransform(translationX: -origin.x, y: -origin.y))
    }

    // Downscale excessively large camera images (> 2200px) to speed up Vision while keeping sharp text
    let maxDim = max(ciImage.extent.width, ciImage.extent.height)
    if maxDim > 2200.0 {
        let scale = 2200.0 / maxDim
        ciImage = ciImage.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
    }

    // Mild contrast enhancement for better digit separation on camera photos
    if let colorControls = CIFilter(name: "CIColorControls") {
        colorControls.setValue(ciImage, forKey: kCIInputImageKey)
        colorControls.setValue(1.12, forKey: kCIInputContrastKey)
        colorControls.setValue(0.0, forKey: kCIInputBrightnessKey)
        if let output = colorControls.outputImage {
            ciImage = output
        }
    }

    // Mild luminance sharpening to crisp up digits
    if let sharpen = CIFilter(name: "CISharpenLuminance") {
        sharpen.setValue(ciImage, forKey: kCIInputImageKey)
        sharpen.setValue(0.35, forKey: kCIInputSharpnessKey)
        if let output = sharpen.outputImage {
            ciImage = output
        }
    }

    let context = CIContext(options: [.useSoftwareRenderer: false])
    return context.createCGImage(ciImage, from: ciImage.extent)
}

func makeToken(text: String, box: CGRect, confidence: Float) -> OCRToken {
    let centerX = Double(box.origin.x + box.size.width / 2.0)
    // Vision origin is bottom-left; convert Y to top-to-bottom (0 = top, 1 = bottom)
    let centerY = 1.0 - Double(box.origin.y + box.size.height / 2.0)
    return OCRToken(
        text: text,
        x: round5(centerX),
        y: round5(centerY),
        w: round5(Double(box.size.width)),
        h: round5(Double(box.size.height)),
        confidence: round5(Double(confidence))
    )
}

func extractTokens(from observation: VNRecognizedTextObservation) -> [OCRToken] {
    let candidates = observation.topCandidates(3)
    guard let top = candidates.first else {
        return []
    }

    // If top candidate is a short mixed token (e.g. "I2") and a close runner-up is purely numeric, prefer numeric
    var chosen = top
    let trimmedTop = top.string.trimmingCharacters(in: .whitespacesAndNewlines)
    let letters = ["B", "I", "N", "G", "O"]
    if trimmedTop.count <= 2 && !letters.contains(trimmedTop.uppercased()) &&
        !trimmedTop.allSatisfy({ $0.isNumber }) {
        for alt in candidates.dropFirst() {
            let altTrimmed = alt.string.trimmingCharacters(in: .whitespacesAndNewlines)
            if !altTrimmed.isEmpty && altTrimmed.count <= 2 && altTrimmed.allSatisfy({ $0.isNumber }) && alt.confidence >= 0.3 {
                chosen = alt
                break
            }
        }
    }

    let fullText = chosen.string
    guard !fullText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
        return []
    }

    // Split multi-token observations (e.g. "4 19 33 52 68" or "4 | 19 | 33") into individual tokens
    // while keeping card codes like "#0001" intact.
    guard let regex = try? NSRegularExpression(pattern: "[^\\s|,;]+", options: []) else {
        return [makeToken(text: fullText.trimmingCharacters(in: .whitespacesAndNewlines),
                          box: observation.boundingBox,
                          confidence: chosen.confidence)]
    }

    let nsRange = NSRange(fullText.startIndex..<fullText.endIndex, in: fullText)
    let matches = regex.matches(in: fullText, options: [], range: nsRange)

    if matches.count <= 1 {
        let single = fullText.trimmingCharacters(in: .whitespacesAndNewlines)
        if single.isEmpty { return [] }
        return [makeToken(text: single, box: observation.boundingBox, confidence: chosen.confidence)]
    }

    var tokens: [OCRToken] = []
    let obsBox = observation.boundingBox
    let totalChars = max(1, fullText.count)

    for match in matches {
        guard let swiftRange = Range(match.range, in: fullText) else { continue }
        let subtext = String(fullText[swiftRange])
        if subtext.isEmpty { continue }

        if let subRect = try? chosen.boundingBox(for: swiftRange)?.boundingBox,
           subRect.width > 0, subRect.height > 0 {
            tokens.append(makeToken(text: subtext, box: subRect, confidence: chosen.confidence))
        } else {
            // Fallback: proportional horizontal slice inside observation bounding box
            let startFrac = CGFloat(match.range.location) / CGFloat(totalChars)
            let lenFrac = CGFloat(match.range.length) / CGFloat(totalChars)
            let fallbackBox = CGRect(
                x: obsBox.origin.x + obsBox.size.width * startFrac,
                y: obsBox.origin.y,
                width: max(0.005, obsBox.size.width * lenFrac),
                height: obsBox.size.height
            )
            tokens.append(makeToken(text: subtext, box: fallbackBox, confidence: chosen.confidence))
        }
    }

    return tokens
}

// --- Main Entrypoint ---

guard CommandLine.arguments.count >= 2 else {
    emitAndExit(OCROutput(ok: false, tokens: [], error: "Usage: card-ocr <image-path>"), exitCode: 1)
}

let imagePath = CommandLine.arguments[1]
let imageURL = URL(fileURLWithPath: imagePath)

guard FileManager.default.fileExists(atPath: imagePath) else {
    emitAndExit(OCROutput(ok: false, tokens: [], error: "Image file not found: \(imagePath)"), exitCode: 1)
}

guard let cgImage = loadAndEnhanceImage(from: imageURL) else {
    emitAndExit(OCROutput(ok: false, tokens: [], error: "Failed to load image"), exitCode: 1)
}

func recognize(_ image: CGImage, orientation: CGImagePropertyOrientation = .up, level: VNRequestTextRecognitionLevel = .accurate) throws -> OCRVariant {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = level
    request.usesLanguageCorrection = false
    request.minimumTextHeight = 0.006

    let handler = VNImageRequestHandler(cgImage: image, orientation: orientation, options: [:])
    try handler.perform([request])
    let tokens = (request.results ?? []).flatMap(extractTokens)
    let sideways = orientation == .left || orientation == .right
    let aspect = Double(image.width) / Double(image.height)
    return OCRVariant(tokens: tokens, aspectRatio: sideways ? 1 / aspect : aspect)
}

func straightenCards(in image: CGImage) throws -> [CGImage] {
    let request = VNDetectRectanglesRequest()
    request.maximumObservations = 3
    request.minimumSize = 0.14
    request.minimumAspectRatio = 0.28
    request.minimumConfidence = 0.60
    request.quadratureTolerance = 30
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])

    let source = CIImage(cgImage: image)
    let context = CIContext()
    func pixel(_ point: CGPoint) -> CIVector {
        CIVector(x: point.x * source.extent.width, y: point.y * source.extent.height)
    }

    return (request.results ?? []).compactMap { rectangle in
        guard let filter = CIFilter(name: "CIPerspectiveCorrection") else { return nil }
        filter.setValue(source, forKey: kCIInputImageKey)
        filter.setValue(pixel(rectangle.topLeft), forKey: "inputTopLeft")
        filter.setValue(pixel(rectangle.topRight), forKey: "inputTopRight")
        filter.setValue(pixel(rectangle.bottomLeft), forKey: "inputBottomLeft")
        filter.setValue(pixel(rectangle.bottomRight), forKey: "inputBottomRight")
        guard let corrected = filter.outputImage, corrected.extent.width >= 100, corrected.extent.height >= 100 else {
            return nil
        }
        return context.createCGImage(corrected, from: corrected.extent)
    }
}

func recognizeRegion(_ region: OCRRegion, in image: CGImage) -> OCRVariant {
    let width = Double(image.width)
    let height = Double(image.height)
    let bounds = CGRect(x: 0, y: 0, width: width, height: height)
    let area = CGRect(
        x: (region.x - region.width / 2) * width,
        y: (region.y - region.height / 2) * height,
        width: region.width * width,
        height: region.height * height
    ).integral.intersection(bounds)
    guard !area.isEmpty, let cropped = image.cropping(to: area) else {
        return OCRVariant(tokens: [], aspectRatio: 1)
    }
    let tokens = (try? recognize(cropped).tokens) ?? []
    return OCRVariant(tokens: tokens, aspectRatio: Double(cropped.width) / Double(cropped.height))
}

do {
    if CommandLine.arguments.count == 4 && CommandLine.arguments[2] == "--regions" {
        let json = Data(CommandLine.arguments[3].utf8)
        let regions = try JSONDecoder().decode([OCRRegion].self, from: json)
        let variants = regions.prefix(5).map { recognizeRegion($0, in: cgImage) }
        emitAndExit(OCROutput(ok: true, tokens: [], error: nil, variants: variants))
    }
    if CommandLine.arguments.contains("--retry") {
        var variants = [CGImagePropertyOrientation.right, .left, .down].compactMap {
            try? recognize(cgImage, orientation: $0)
        }
        if let quickerReading = try? recognize(cgImage, level: .fast) {
            variants.append(quickerReading)
        }
        let corrected = (try? straightenCards(in: cgImage)) ?? []
        variants.append(contentsOf: corrected.compactMap { try? recognize($0) })
        emitAndExit(OCROutput(ok: true, tokens: [], error: nil, variants: variants))
    }

    let original = try recognize(cgImage)
    emitAndExit(OCROutput(ok: true, tokens: original.tokens, error: nil, variants: [original]))
} catch {
    emitAndExit(OCROutput(ok: false, tokens: [], error: "Falha no reconhecimento de texto da imagem."), exitCode: 1)
}
