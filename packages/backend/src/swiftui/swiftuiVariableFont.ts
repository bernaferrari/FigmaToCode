export const swiftVariableFontSource = `func figmaVariableFont(
  _ family: String, size: CGFloat, axes: [Int: Double]
) -> CTFont? {
  let base = CTFontCreateWithName(family as CFString, size, nil)
  guard (CTFontCopyFamilyName(base) as String).caseInsensitiveCompare(family) == .orderedSame ||
        (CTFontCopyPostScriptName(base) as String).caseInsensitiveCompare(family) == .orderedSame,
        let available = CTFontCopyVariationAxes(base) as? [[String: Any]] else { return nil }
  var settings: [NSNumber: NSNumber] = [:]
  for axis in available {
    guard let id = axis[kCTFontVariationAxisIdentifierKey as String] as? NSNumber,
          let requested = axes[id.intValue],
          let minimum = axis[kCTFontVariationAxisMinimumValueKey as String] as? NSNumber,
          let maximum = axis[kCTFontVariationAxisMaximumValueKey as String] as? NSNumber else { continue }
    settings[id] = NSNumber(value: min(max(requested, minimum.doubleValue), maximum.doubleValue))
  }
  guard !settings.isEmpty else { return nil }
  let descriptor = CTFontDescriptorCreateWithAttributes(
    [kCTFontVariationAttribute as String: settings] as CFDictionary
  )
  return CTFontCreateCopyWithAttributes(base, size, nil, descriptor)
}`;
