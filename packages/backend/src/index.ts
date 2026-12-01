export { flutterMain } from "./flutter/flutterMain";
export type { NormalizedNode, NormalizedTextSegment } from "./normalizedNode";
export { htmlMain, generateHTMLPreview } from "./html/htmlMain";
export { tailwindMain } from "./tailwind/tailwindMain";
export { swiftuiMain } from "./swiftui/swiftuiMain";
export { composeMain } from "./compose/composeMain";
export {
  extractProjectImageNodeIds,
  generateProjectZip,
  replaceProjectImagePlaceholders,
} from "./zipGenerator";
export {
  convertToCode,
  renderSelection,
} from "./common/retrieveUI/convertToCode";
export { run } from "./code";
export * from "./messaging";

export { convertSolidColor } from "./common/retrieveUI/retrieveColors";
