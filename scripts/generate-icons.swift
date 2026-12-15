// Generates the GatePass iOS app icons and launch-screen logo.
//
//   swift scripts/generate-icons.swift
//
// Uses only macOS CoreGraphics (no npm packages). The drawing uses the same
// 100 x 100 geometry as src/components/gate-pass-logo.tsx — keep them in sync.

import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let assets = root.appendingPathComponent("ios/GatePass/Images.xcassets")

func color(_ hex: UInt32, _ alpha: CGFloat = 1) -> CGColor {
  CGColor(
    srgbRed: CGFloat((hex >> 16) & 0xFF) / 255,
    green: CGFloat((hex >> 8) & 0xFF) / 255,
    blue: CGFloat(hex & 0xFF) / 255,
    alpha: alpha)
}

let navy = color(0x0B1B3A)
let navySoft = color(0x132A55)
let shieldTop = color(0x4F8BFF)
let shieldBottom = color(0x1E40AF)
let green = color(0x34D399)

// --- Logo geometry (SVG coordinates, y grows downwards) ---
func shieldPath() -> CGPath {
  let p = CGMutablePath()
  p.move(to: CGPoint(x: 50, y: 6))
  p.addLine(to: CGPoint(x: 84, y: 18))
  p.addLine(to: CGPoint(x: 84, y: 46))
  p.addCurve(to: CGPoint(x: 50, y: 94), control1: CGPoint(x: 84, y: 69), control2: CGPoint(x: 69, y: 86))
  p.addCurve(to: CGPoint(x: 16, y: 46), control1: CGPoint(x: 31, y: 86), control2: CGPoint(x: 16, y: 69))
  p.addLine(to: CGPoint(x: 16, y: 18))
  p.closeSubpath()
  return p
}

func doorwayPath() -> CGPath {
  let p = CGMutablePath()
  p.move(to: CGPoint(x: 38, y: 77))
  p.addLine(to: CGPoint(x: 38, y: 50))
  // Semicircle over the top from (38,50) to (62,50).
  p.addArc(center: CGPoint(x: 50, y: 50), radius: 12, startAngle: .pi, endAngle: 0, clockwise: false)
  p.addLine(to: CGPoint(x: 62, y: 77))
  p.closeSubpath()
  return p
}

func checkPath() -> CGPath {
  let p = CGMutablePath()
  p.move(to: CGPoint(x: 43.5, y: 61.5))
  p.addLine(to: CGPoint(x: 48.5, y: 66.5))
  p.addLine(to: CGPoint(x: 57, y: 57))
  return p
}

/// Draws the logo mark into a context already mapped to 100x100 SVG space.
func drawMark(_ ctx: CGContext) {
  let space = CGColorSpace(name: CGColorSpace.sRGB)!
  let gradient = CGGradient(colorsSpace: space, colors: [shieldTop, shieldBottom] as CFArray, locations: [0, 1])!

  ctx.saveGState()
  ctx.addPath(shieldPath())
  ctx.clip()
  // Same direction as the SVG gradient (x1=0,y1=0 -> x2=0.6,y2=1 of the bbox).
  ctx.drawLinearGradient(gradient, start: CGPoint(x: 16, y: 6), end: CGPoint(x: 56.8, y: 94), options: [])
  ctx.restoreGState()

  ctx.addPath(doorwayPath())
  ctx.setFillColor(navy)
  ctx.fillPath()

  ctx.addPath(checkPath())
  ctx.setStrokeColor(green)
  ctx.setLineWidth(5)
  ctx.setLineCap(.round)
  ctx.setLineJoin(.round)
  ctx.strokePath()
}

func render(size: Int, opaqueBackground: Bool, markScale: CGFloat, to url: URL) {
  let space = CGColorSpace(name: CGColorSpace.sRGB)!
  let ctx = CGContext(
    data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: space,
    bitmapInfo: opaqueBackground ? CGImageAlphaInfo.noneSkipLast.rawValue : CGImageAlphaInfo.premultipliedLast.rawValue)!
  ctx.interpolationQuality = .high
  ctx.setShouldAntialias(true)

  // Map 100x100 SVG space (y down) onto the bitmap (y up).
  let s = CGFloat(size) / 100
  ctx.translateBy(x: 0, y: CGFloat(size))
  ctx.scaleBy(x: s, y: -s)

  if opaqueBackground {
    let bg = CGGradient(colorsSpace: space, colors: [navySoft, navy] as CFArray, locations: [0, 1])!
    ctx.drawLinearGradient(bg, start: CGPoint(x: 0, y: 0), end: CGPoint(x: 100, y: 100), options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
  }

  let offset = (100 - 100 * markScale) / 2
  ctx.translateBy(x: offset, y: offset)
  ctx.scaleBy(x: markScale, y: markScale)
  drawMark(ctx)

  let image = ctx.makeImage()!
  let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, image, nil)
  CGImageDestinationFinalize(dest)
}

// --- App icon (opaque, no transparency allowed by Apple) ---
let iconDir = assets.appendingPathComponent("AppIcon.appiconset")
let iconSlots: [(size: String, scale: Int, idiom: String)] = [
  ("20x20", 2, "iphone"), ("20x20", 3, "iphone"),
  ("29x29", 2, "iphone"), ("29x29", 3, "iphone"),
  ("40x40", 2, "iphone"), ("40x40", 3, "iphone"),
  ("60x60", 2, "iphone"), ("60x60", 3, "iphone"),
  ("1024x1024", 1, "ios-marketing"),
]
var images: [[String: String]] = []
for slot in iconSlots {
  let points = Int(slot.size.split(separator: "x")[0])!
  let pixels = points * slot.scale
  let name = "AppIcon-\(pixels).png"
  render(size: pixels, opaqueBackground: true, markScale: 0.72, to: iconDir.appendingPathComponent(name))
  images.append(["filename": name, "idiom": slot.idiom, "scale": "\(slot.scale)x", "size": slot.size])
}
let iconJSON: [String: Any] = ["images": images, "info": ["author": "xcode", "version": 1]]
try! JSONSerialization.data(withJSONObject: iconJSON, options: [.prettyPrinted, .sortedKeys])
  .write(to: iconDir.appendingPathComponent("Contents.json"))

// --- Launch logo (transparent; the storyboard paints the navy background) ---
let launchDir = assets.appendingPathComponent("LaunchLogo.imageset")
try! FileManager.default.createDirectory(at: launchDir, withIntermediateDirectories: true)
var launchImages: [[String: String]] = []
for scale in 1...3 {
  let name = "LaunchLogo@\(scale)x.png"
  render(size: 112 * scale, opaqueBackground: false, markScale: 1, to: launchDir.appendingPathComponent(name))
  launchImages.append(["filename": name, "idiom": "universal", "scale": "\(scale)x"])
}
let launchJSON: [String: Any] = ["images": launchImages, "info": ["author": "xcode", "version": 1]]
try! JSONSerialization.data(withJSONObject: launchJSON, options: [.prettyPrinted, .sortedKeys])
  .write(to: launchDir.appendingPathComponent("Contents.json"))

print("Generated \(iconSlots.count) app icons and 3 launch logos.")
