import { zipSync } from "fflate";
import type { DownloadProjectFormat } from "types";
import { projectImagePattern } from "./common/projectAssets";
import { writeJson, type ProjectMetadata } from "./common/projectFiles";
import { composeProjectFiles } from "./compose/composeProject";
import { flutterProjectFiles } from "./flutter/flutterProject";
import { swiftUIProjectFiles } from "./swiftui/swiftuiProject";
import { webProjectFiles, type WebProjectSettings } from "./html/webProject";

export interface ProjectImage {
  name: string;
  bytes: Uint8Array;
  nodeId: string;
}

const removeExtension = (fileName: string) => fileName.replace(/\.[^.]+$/, "");
const getImagePath = (
  image: ProjectImage,
  format: DownloadProjectFormat,
): string => {
  if (format === "flutter") {
    return `assets/images/${image.name}`;
  }
  if (format === "swiftui") {
    return removeExtension(image.name);
  }
  if (format === "compose") return composeDrawableName(image);
  if (format === "html" || format === "twig") {
    return `images/${image.name}`;
  }
  return `/images/${image.name}`;
};

function composeDrawableName(image: ProjectImage): string {
  return `figma_${removeExtension(image.name)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")}`;
}

export const extractProjectImageNodeIds = (
  code: string,
  prefix: string,
): Set<string> => {
  const nodeIds = new Set<string>();
  for (const match of code.matchAll(
    new RegExp(projectImagePattern(prefix), "g"),
  )) {
    nodeIds.add(decodeURIComponent(match[1]));
  }
  return nodeIds;
};

export const replaceProjectImagePlaceholders = (
  code: string,
  images: ProjectImage[],
  format: DownloadProjectFormat,
  prefix: string,
): string => {
  const imagesByNodeId = new Map(images.map((image) => [image.nodeId, image]));
  const resolveImage = (encodedNodeId: string): ProjectImage => {
    const nodeId = decodeURIComponent(encodedNodeId);
    const image = imagesByNodeId.get(nodeId);
    if (!image) {
      throw new Error(`Missing exported image for Figma node ${nodeId}.`);
    }
    return image;
  };

  let replacedCode = code;
  const marker = projectImagePattern(prefix);
  if (format === "flutter") {
    replacedCode = replacedCode.replace(
      new RegExp(`NetworkImage\\("${marker}"\\)`, "g"),
      (_match, encodedNodeId: string) =>
        `AssetImage("${getImagePath(resolveImage(encodedNodeId), format)}")`,
    );
  }

  replacedCode = replacedCode.replace(
    new RegExp(marker, "g"),
    (_match, encodedNodeId: string) =>
      getImagePath(resolveImage(encodedNodeId), format),
  );

  if (replacedCode.includes(prefix)) {
    throw new Error("Failed to resolve every exported image reference.");
  }

  return replacedCode;
};

export function generateProjectZip(
  code: string,
  framework: string,
  images: ProjectImage[],
  format: DownloadProjectFormat,
  rootName = "figma-export",
  tailwindSettings: WebProjectSettings = { useTailwind4: true },
  project?: ProjectMetadata,
): Uint8Array {
  const rootDir = rootName || "figma-export";
  const files =
    format === "compose"
      ? composeProjectFiles(
          code,
          project?.kind === "compose" ? project.entry : undefined,
        )
      : format === "flutter"
        ? flutterProjectFiles(
            code,
            rootDir,
            images.length > 0,
            project?.kind === "flutter" ? project.dependencies : undefined,
          )
        : format === "swiftui"
          ? swiftUIProjectFiles(code, rootDir)
          : webProjectFiles(
              code,
              rootDir,
              format,
              framework === "Tailwind",
              tailwindSettings,
              project?.kind === "styled-components" ? project.entry : undefined,
            );

  for (const image of images) {
    if (format === "compose") {
      files[`src/main/res/drawable-nodpi/${composeDrawableName(image)}.png`] =
        image.bytes;
    } else if (format === "flutter") {
      files[`assets/images/${image.name}`] = image.bytes;
    } else if (format === "swiftui") {
      const assetName = removeExtension(image.name);
      files[`${rootDir}/Assets.xcassets/${assetName}.imageset/${image.name}`] =
        image.bytes;
      files[`${rootDir}/Assets.xcassets/${assetName}.imageset/Contents.json`] =
        writeJson({
          images: [
            {
              filename: image.name,
              idiom: "universal",
              scale: "1x",
            },
            {
              idiom: "universal",
              scale: "2x",
            },
            {
              idiom: "universal",
              scale: "3x",
            },
          ],
          info: {
            author: "xcode",
            version: 1,
          },
        });
    } else if (format === "html" || format === "twig") {
      files[`${rootDir}/images/${image.name}`] = image.bytes;
    } else {
      files[`public/images/${image.name}`] = image.bytes;
    }
  }

  try {
    return zipSync(files, { level: 6 });
  } catch (error) {
    console.error("Zip creation failed:", error);
    throw new Error(
      "Failed to create project archive. The project might be too large or complex.",
    );
  }
}
